import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { MerchantRepository } from './merchant.repository';
import {
  MerchantStatus,
  MerchantWebhookConfigDto,
  MerchantWebhookDeliveryLogDto,
} from '@fulfillio/contracts';
import { validateOutboundWebhookUrl } from '../../common/utils/webhook-url.util';
import { assertSafeWebOrMediaUrl } from '../../common/utils/url-safety.util';
import {
  encryptString,
  maskSecret,
  resolveEncryptedOrPlaintextSecret,
} from '../../common/utils/credential-cipher.util';
import { RedisService } from '../../redis/redis.service';
import { getApiKeyCacheKey } from '../auth/guards/api-key-lookup.util';

@Injectable()
export class MerchantService {
  constructor(
    private readonly merchantRepository: MerchantRepository,
    @Optional() private readonly redis?: RedisService,
  ) {}

  private sanitizeMerchant<T extends Record<string, any>>(
    merchant: T,
    options?: { redactSensitivePii?: boolean },
  ): Omit<T, 'apiKeyHash' | 'webhookSecret'> {
    if (!merchant || typeof merchant !== 'object') return merchant;
    const { apiKeyHash: _apiKeyHash, webhookSecret: _webhookSecret, ...safe } = merchant as any;
    if (options?.redactSensitivePii) {
      const kyc = (safe.kycData as Record<string, any>) || null;
      const payout = (safe.payoutAccount as Record<string, any>) || null;
      safe.kycData = kyc
        ? { verificationStatus: kyc.verificationStatus || 'UNVERIFIED' }
        : { verificationStatus: 'UNVERIFIED' };
      safe.payoutAccount = payout
        ? { status: payout.status || 'UNVERIFIED', provider: payout.provider || '' }
        : { status: 'UNVERIFIED' };
    }
    return safe;
  }

  /**
   * Super Admin: List all merchants with filtering & pagination
   */
  async listMerchants(
    options: {
      status?: MerchantStatus;
      search?: string;
      page?: number;
      limit?: number;
    },
    redactSensitivePii = false,
  ) {
    const page = Math.max(1, Number(options.page || 1));
    const limit = Math.min(100, Math.max(1, Number(options.limit || 20)));
    const offset = (page - 1) * limit;

    const [rawItems, total] = await Promise.all([
      this.merchantRepository.findAll({
        status: options.status,
        search: options.search,
        limit,
        offset,
      }),
      this.merchantRepository.countAll({
        status: options.status,
        search: options.search,
      }),
    ]);

    const items = rawItems.map((m) => this.sanitizeMerchant(m, { redactSensitivePii }));

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Super Admin: Get single merchant detail by ID
   */
  async getMerchantDetail(id: string, redactSensitivePii = false) {
    const merchant = await this.merchantRepository.findByIdOrCode(id);
    if (!merchant) {
      throw new NotFoundException(`Merchant with ID '${id}' not found`);
    }
    return this.sanitizeMerchant(merchant, { redactSensitivePii });
  }

  /**
   * Get merchant profile, payout setup & identity info from PostgreSQL
   */
  async getProfile(merchantId: string) {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantId);

    if (!merchant) {
      throw new NotFoundException(`Merchant ${merchantId} not found`);
    }

    const primaryUser = merchant.users[0];
    const ownerName = (merchant as any).ownerName || primaryUser?.name || merchant.businessName;
    const rawPayout = (merchant.payoutAccount as Record<string, any>) || null;
    const hasPayoutCoordinates = Boolean(
      rawPayout &&
        (String(rawPayout.accountNumber || '').trim() ||
          String(rawPayout.bkashMerchantNumber || '').trim() ||
          String(rawPayout.bkashNumber || '').trim()),
    );

    const defaultPayout = {
      provider: '',
      accountHolder: ownerName,
      accountNumber: '',
      branchName: '',
      routingNumber: '',
      bkashMerchantNumber: '',
      chequeLeafUrl: '',
      frequency: 'Weekly',
      status: 'UNVERIFIED',
    };

    const resolvedPayout = hasPayoutCoordinates
      ? {
          ...defaultPayout,
          ...rawPayout,
          bkashMerchantNumber:
            rawPayout?.bkashMerchantNumber || rawPayout?.bkashNumber || '',
          status: rawPayout?.status || 'PENDING_REVIEW',
        }
      : defaultPayout;

    const rawKyc = ((merchant as any).kycData as Record<string, any>) || null;
    const hasKycDocs = Boolean(
      rawKyc &&
        String(rawKyc.nidDocUrl || '').trim() &&
        String(rawKyc.selfieDocUrl || '').trim(),
    );

    const resolvedKyc = rawKyc
      ? {
          tradeLicenseNo: rawKyc.tradeLicenseNo || '',
          tradeLicenseDocUrl: rawKyc.tradeLicenseDocUrl || '',
          nidNumber: rawKyc.nidNumber || '',
          nidDocUrl: rawKyc.nidDocUrl || '',
          nidBackDocUrl: rawKyc.nidBackDocUrl || '',
          selfieDocUrl: rawKyc.selfieDocUrl || '',
          verificationStatus:
            rawKyc.verificationStatus === 'VERIFIED'
              ? 'VERIFIED'
              : rawKyc.verificationStatus === 'REJECTED'
                ? 'REJECTED'
                : hasKycDocs
                  ? rawKyc.verificationStatus || 'PENDING_REVIEW'
                  : 'UNVERIFIED',
          submittedAt: rawKyc.submittedAt,
          verifiedAt:
            rawKyc.verificationStatus === 'VERIFIED' ? rawKyc.verifiedAt : undefined,
          reviewedAt: rawKyc.reviewedAt,
          rejectionReason: rawKyc.rejectionReason || undefined,
          notes: rawKyc.notes || undefined,
        }
      : {
          tradeLicenseNo: '',
          tradeLicenseDocUrl: '',
          nidNumber: '',
          nidDocUrl: '',
          nidBackDocUrl: '',
          selfieDocUrl: '',
          verificationStatus: 'UNVERIFIED',
        };

    return {
      id: merchant.id,
      merchantCode: merchant.merchantCode,
      businessName: merchant.businessName,
      storeName: merchant.businessName,
      ownerName,
      email: merchant.email,
      phone: merchant.phone || '',
      location: merchant.location || '',
      personalAddress: (merchant as any).personalAddress || '',
      logoUrl: (merchant as any).logoUrl || null,
      status: merchant.status,
      verified: merchant.status === 'APPROVED',
      baseHandlingFee: Number(merchant.baseHandlingFee),
      monthlyStorageFee: Number(merchant.monthlyStorageFee),
      webhookUrl: merchant.webhookUrl,
      payoutMethod: 'Bank Transfer / bKash',
      payoutSchedule: resolvedPayout.frequency || 'Weekly',
      payoutAccount: resolvedPayout,
      kycData: resolvedKyc,
      socialChannels: (merchant.socialChannels as Array<any>) || [],
    };
  }

  /**
   * Update merchant profile, payout account & social channels in PostgreSQL
   */
  async updateProfile(merchantId: string, data: any, actingUserId?: string) {
    const existing = await this.merchantRepository.findByIdOrCode(merchantId);
    if (!existing) {
      throw new NotFoundException(`Merchant '${merchantId}' not found`);
    }

    const rawEmail = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    if (
      data.email !== undefined &&
      (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail))
    ) {
      throw new BadRequestException('Please provide a valid email address.');
    }
    const existingEmail = String(existing.email || '').trim().toLowerCase();
    const emailChanged = Boolean(rawEmail && rawEmail !== existingEmail);

    const resolvedBusinessName = data.businessName || data.storeName;
    const rawLogoUrl = data.logoUrl || data.avatarUrl;
    const resolvedLogoUrl =
      typeof rawLogoUrl === 'string' && rawLogoUrl.trim()
        ? assertSafeWebOrMediaUrl(rawLogoUrl, 'logoUrl', {
            allowDataImage: true,
            allowDataPdf: false,
            allowRelativeUploads: true,
          })
        : undefined;

    if (Array.isArray(data.socialChannels)) {
      for (const ch of data.socialChannels) {
        if (!ch || typeof ch !== 'object') continue;
        const rawUrl = typeof ch.url === 'string' ? ch.url.trim() : '';
        if (!rawUrl) continue;
        const isWhatsappPhone =
          String(ch.platform || '').trim().toLowerCase() === 'whatsapp' &&
          /^\+?[0-9\s\-()]{6,25}$/.test(rawUrl);
        if (!isWhatsappPhone) {
          ch.url = assertSafeWebOrMediaUrl(rawUrl, 'socialChannels[].url', {
            allowDataImage: false,
            allowDataPdf: false,
            allowRelativeUploads: false,
          });
        }
      }
    }

    if (data.payoutAccount && typeof data.payoutAccount === 'object') {
      const chequeLeaf =
        typeof data.payoutAccount.chequeLeafUrl === 'string'
          ? data.payoutAccount.chequeLeafUrl.trim()
          : '';
      if (chequeLeaf) {
        data.payoutAccount.chequeLeafUrl = assertSafeWebOrMediaUrl(
          chequeLeaf,
          'payoutAccount.chequeLeafUrl',
          {
            allowDataImage: true,
            allowDataPdf: true,
            allowRelativeUploads: true,
          },
        );
      }
    }

    if (data.kycData && typeof data.kycData === 'object') {
      for (const docField of ['tradeLicenseDocUrl', 'nidDocUrl', 'nidBackDocUrl', 'selfieDocUrl']) {
        const rawDocUrl =
          typeof data.kycData[docField] === 'string' ? data.kycData[docField].trim() : '';
        if (rawDocUrl) {
          data.kycData[docField] = assertSafeWebOrMediaUrl(rawDocUrl, `kycData.${docField}`, {
            allowDataImage: true,
            allowDataPdf: true,
            allowRelativeUploads: true,
          });
        }
      }
    }

    const nowIso = new Date().toISOString();
    const existingPayout = (existing.payoutAccount as Record<string, any>) || {};
    const payoutPayload = data.payoutAccount
      ? {
          ...existingPayout,
          ...data.payoutAccount,
          bkashMerchantNumber:
            data.payoutAccount.bkashMerchantNumber ??
            data.payoutAccount.bkashNumber ??
            existingPayout.bkashMerchantNumber ??
            '',
          bkashNumber:
            data.payoutAccount.bkashNumber ??
            data.payoutAccount.bkashMerchantNumber ??
            existingPayout.bkashNumber ??
            '',
          status: 'PENDING_REVIEW', // Strict Verification Lock on updates
          submittedAt: nowIso,
          updatedAt: nowIso,
          verifiedAt: null,
          rejectionReason: null,
        }
      : undefined;

    const existingKyc = ((existing as any).kycData as Record<string, any>) || {};
    let kycPayload: Record<string, any> | undefined;
    if (data.kycData) {
      const mergedKyc = {
        ...existingKyc,
        ...data.kycData,
      };
      const hasRequiredDocs = Boolean(
        String(mergedKyc.nidDocUrl || '').trim() &&
          String(mergedKyc.selfieDocUrl || '').trim(),
      );
      kycPayload = {
        ...mergedKyc,
        // Never allow client to self-verify KYC; require system/admin review once NID + photo are uploaded
        verificationStatus: hasRequiredDocs ? 'PENDING_REVIEW' : 'UNVERIFIED',
        submittedAt: hasRequiredDocs ? nowIso : mergedKyc.submittedAt || null,
        verifiedAt: null,
        rejectionReason: null,
      };
    }

    const updateData = {
      ...(resolvedBusinessName && { businessName: resolvedBusinessName }),
      ...(data.ownerName && { ownerName: data.ownerName }),
      ...(data.phone && { phone: data.phone }),
      ...(data.location && { location: data.location }),
      ...(data.personalAddress !== undefined && {
        personalAddress: data.personalAddress,
      }),
      ...(resolvedLogoUrl && { logoUrl: resolvedLogoUrl }),
      ...(payoutPayload && { payoutAccount: payoutPayload }),
      ...(kycPayload && { kycData: kycPayload }),
      ...(data.socialChannels && { socialChannels: data.socialChannels }),
    };

    const updated = emailChanged
      ? await this.merchantRepository.updateProfileWithEmail(existing.id, updateData, {
          newEmail: rawEmail,
          oldEmail: existing.email,
          actingUserId,
        })
      : await this.merchantRepository.update(existing.id, updateData);

    return {
      message: 'Profile updated successfully',
      merchant: this.sanitizeMerchant(updated),
      payoutAccount: payoutPayload || (updated.payoutAccount as Record<string, any>),
      payoutStatus: payoutPayload ? 'PENDING_REVIEW' : 'UNCHANGED',
      kycData: kycPayload || ((updated as any).kycData as Record<string, any>),
    };
  }

  /**
   * Save uploaded document (cheque leaf, KYC, or trade license) as validated raster/PDF Data URL
   */
  async saveUploadedDocument(
    _merchantId: string,
    fileInfo: { fileName: string; fileType?: string; base64Data?: string },
  ) {
    const fileName = String(fileInfo?.fileName || '').trim();
    if (!fileName) {
      throw new BadRequestException('fileName is required.');
    }

    const rawData = typeof fileInfo?.base64Data === 'string' ? fileInfo.base64Data.trim() : '';
    if (!rawData) {
      throw new BadRequestException(
        'base64Data is required and must be a valid raster image or PDF Data URL.',
      );
    }

    if (rawData.length > 10 * 1024 * 1024) {
      throw new BadRequestException('Uploaded document exceeds maximum allowed size.');
    }

    const validatedDataUrl = assertSafeWebOrMediaUrl(rawData, 'base64Data', {
      allowDataImage: true,
      allowDataPdf: true,
      allowRelativeUploads: false,
    });

    if (!validatedDataUrl.toLowerCase().startsWith('data:')) {
      throw new BadRequestException(
        'base64Data must be a valid base64 raster image (png/jpeg/webp/gif) or PDF Data URL.',
      );
    }

    return {
      url: validatedDataUrl,
      fileName,
      uploadedAt: new Date().toISOString(),
    };
  }

  /**
   * Super Admin: Approve or Reject merchant payout account details
   */
  async updatePayoutStatus(
    merchantId: string,
    payload: {
      status: 'VERIFIED' | 'REJECTED' | 'PENDING_REVIEW';
      rejectionReason?: string;
    },
  ) {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantId);
    if (!merchant) {
      throw new NotFoundException(`Merchant with ID '${merchantId}' not found`);
    }

    const nowIso = new Date().toISOString();
    const existingPayout = (merchant.payoutAccount as Record<string, any>) || {};
    const updatedPayout = {
      ...existingPayout,
      status: payload.status,
      updatedAt: nowIso,
      reviewedAt: nowIso,
      rejectionReason:
        payload.status === 'REJECTED'
          ? payload.rejectionReason || 'Payout details verification failed'
          : null,
      ...(payload.status === 'VERIFIED'
        ? { verifiedAt: nowIso }
        : existingPayout.verifiedAt
          ? { verifiedAt: existingPayout.verifiedAt }
          : {}),
    };

    const updated = await this.merchantRepository.update(merchant.id, {
      payoutAccount: updatedPayout,
    });
    return this.sanitizeMerchant(updated);
  }

  /**
   * Super Admin: Approve or Reject merchant KYC documents (NID + Owner Photo)
   */
  async updateKycStatus(
    merchantId: string,
    payload: {
      status: 'VERIFIED' | 'REJECTED' | 'PENDING_REVIEW';
      rejectionReason?: string;
    },
  ) {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantId);
    if (!merchant) {
      throw new NotFoundException(`Merchant with ID '${merchantId}' not found`);
    }

    const existingKyc = ((merchant as any).kycData as Record<string, any>) || {};
    const hasRequiredDocs = Boolean(
      String(existingKyc.nidDocUrl || '').trim() &&
        String(existingKyc.selfieDocUrl || '').trim(),
    );

    if (payload.status === 'VERIFIED' && !hasRequiredDocs) {
      throw new BadRequestException(
        'Cannot verify KYC before National ID card photo and Owner photo are uploaded.',
      );
    }

    const nowIso = new Date().toISOString();
    const updatedKyc = {
      ...existingKyc,
      verificationStatus: payload.status,
      reviewedAt: nowIso,
      rejectionReason:
        payload.status === 'REJECTED'
          ? payload.rejectionReason || 'KYC verification failed'
          : null,
      verifiedAt: payload.status === 'VERIFIED' ? nowIso : null,
    };

    const updated = await this.merchantRepository.update(merchant.id, {
      kycData: updatedKyc,
    });
    return this.sanitizeMerchant(updated);
  }

  private async clearMerchantApiKeyCaches(
    merchantId: string,
    legacyApiKeyHash?: string | null,
  ): Promise<void> {
    if (!this.redis) return;
    const hashes = new Set<string>();
    if (legacyApiKeyHash) {
      hashes.add(legacyApiKeyHash);
    }
    const activeHashes =
      typeof this.merchantRepository.findActiveApiKeyHashes === 'function'
        ? await this.merchantRepository.findActiveApiKeyHashes(merchantId)
        : [];
    for (const hash of activeHashes) {
      if (hash) hashes.add(hash);
    }
    await Promise.all(
      Array.from(hashes).map((hash) => this.redis!.del(getApiKeyCacheKey(hash))),
    );
  }

  private serializeWebhookDeliveryLog(log: any): MerchantWebhookDeliveryLogDto {
    return {
      id: log.id,
      event: log.event,
      endpointUrl: log.endpointUrl,
      attempts: log.attempts,
      statusCode: log.statusCode ?? null,
      responseBody: log.responseBody ?? null,
      isSuccess: Boolean(log.isSuccess),
      failedReason: log.failedReason ?? null,
      nextRetryAt: log.nextRetryAt
        ? log.nextRetryAt instanceof Date
          ? log.nextRetryAt.toISOString()
          : String(log.nextRetryAt)
        : null,
      createdAt:
        log.createdAt instanceof Date ? log.createdAt.toISOString() : String(log.createdAt),
    };
  }

  /**
   * Super Admin: Approve/Suspend merchant & set custom 3PL fee rates
   */
  async updateMerchantStatusAndRates(
    merchantId: string,
    payload: {
      status?: 'PENDING' | 'APPROVED' | 'SUSPENDED';
      baseHandlingFee?: number;
      monthlyStorageFee?: number;
    },
  ) {
    const updated = await this.merchantRepository.update(merchantId, {
      ...(payload.status && { status: payload.status }),
      ...(payload.baseHandlingFee !== undefined && { baseHandlingFee: payload.baseHandlingFee }),
      ...(payload.monthlyStorageFee !== undefined && {
        monthlyStorageFee: payload.monthlyStorageFee,
      }),
    });
    if (payload.status) {
      await this.redis?.del(`auth:merchant:status:${updated.id}`);
      await this.clearMerchantApiKeyCaches(updated.id, updated.apiKeyHash);
    } else if (updated?.apiKeyHash) {
      await this.redis?.del(getApiKeyCacheKey(updated.apiKeyHash));
    }
    return this.sanitizeMerchant(updated);
  }

  /**
   * Configure webhook subscription URL and encrypted HMAC signing secret
   */
  async configureWebhook(
    merchantIdOrCode: string,
    webhookUrl: string,
    rotateSecret = false,
  ) {
    const hasLookup = typeof this.merchantRepository.findByIdOrCode === 'function';
    const existing = hasLookup
      ? await this.merchantRepository.findByIdOrCode(merchantIdOrCode)
      : null;
    if (hasLookup && !existing) {
      throw new NotFoundException(`Merchant '${merchantIdOrCode}' not found`);
    }

    const safeWebhookUrl = await validateOutboundWebhookUrl(webhookUrl);
    const existingSecret = resolveEncryptedOrPlaintextSecret(existing?.webhookSecret);
    const shouldRotate = !existingSecret || Boolean(rotateSecret);
    const plainSecret = shouldRotate
      ? `whsec_${crypto.randomBytes(20).toString('hex')}`
      : existingSecret!;
    const encryptedSecret = encryptString(plainSecret);

    const merchant = await this.merchantRepository.update(existing?.id || merchantIdOrCode, {
      webhookUrl: safeWebhookUrl,
      webhookSecret: encryptedSecret,
    });
    await this.clearMerchantApiKeyCaches(merchant.id, merchant.apiKeyHash);

    return {
      success: true,
      webhookUrl: merchant.webhookUrl,
      webhookSecret: plainSecret,
      webhookSecretMasked: maskSecret(plainSecret),
      hasWebhookSecret: true,
      secretRotated: shouldRotate,
      note: 'Save this secret to verify X-Fulfillio-Signature headers on incoming webhook notifications.',
    };
  }

  /**
   * Get masked webhook configuration for a merchant (never exposes plaintext secret)
   */
  async getWebhookConfig(merchantIdOrCode: string): Promise<MerchantWebhookConfigDto> {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantIdOrCode);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdOrCode}' not found`);
    }
    const plainSecret = resolveEncryptedOrPlaintextSecret(merchant.webhookSecret);
    return {
      webhookUrl: merchant.webhookUrl || null,
      hasWebhookSecret: Boolean(plainSecret),
      webhookSecretMasked: plainSecret ? maskSecret(plainSecret) : null,
    };
  }

  /**
   * Reveal plaintext webhook signing secret for a merchant
   */
  async revealWebhookSecret(merchantIdOrCode: string) {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantIdOrCode);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdOrCode}' not found`);
    }
    const plainSecret = resolveEncryptedOrPlaintextSecret(merchant.webhookSecret);
    if (!plainSecret) {
      throw new NotFoundException('No webhook signing secret is configured yet.');
    }
    return {
      webhookSecret: plainSecret,
      webhookSecretMasked: maskSecret(plainSecret),
    };
  }

  /**
   * Rotate webhook signing secret for a merchant
   */
  async rotateWebhookSecret(merchantIdOrCode: string) {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantIdOrCode);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdOrCode}' not found`);
    }
    if (!merchant.webhookUrl) {
      throw new BadRequestException('Configure a webhook URL before rotating the signing secret.');
    }

    const newSecret = `whsec_${crypto.randomBytes(20).toString('hex')}`;
    const updated = await this.merchantRepository.update(merchant.id, {
      webhookSecret: encryptString(newSecret),
    });
    await this.clearMerchantApiKeyCaches(updated.id, updated.apiKeyHash);

    return {
      success: true,
      webhookUrl: updated.webhookUrl,
      webhookSecret: newSecret,
      webhookSecretMasked: maskSecret(newSecret),
      hasWebhookSecret: true,
    };
  }

  /**
   * List recent webhook delivery logs for a merchant
   */
  async listWebhookLogs(
    merchantIdOrCode: string,
    limit = 25,
  ): Promise<MerchantWebhookDeliveryLogDto[]> {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantIdOrCode);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdOrCode}' not found`);
    }
    const numericLimit = Number(limit);
    const clampedLimit = Math.min(
      100,
      Math.max(1, Number.isFinite(numericLimit) ? Math.floor(numericLimit) : 25),
    );
    const logs = await this.merchantRepository.findWebhookDeliveryLogs(merchant.id, clampedLimit);
    return logs.map((log) => this.serializeWebhookDeliveryLog(log));
  }

  /**
   * Dispatch a signed test ping event to the configured merchant webhook URL and log delivery
   */
  async sendTestWebhookPing(merchantIdOrCode: string) {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantIdOrCode);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdOrCode}' not found`);
    }
    if (!merchant.webhookUrl) {
      throw new BadRequestException('Configure a webhook URL before sending a test ping.');
    }

    const plainSecret = resolveEncryptedOrPlaintextSecret(merchant.webhookSecret);
    if (!plainSecret) {
      throw new BadRequestException('No webhook signing secret is configured.');
    }

    const safeUrl = await validateOutboundWebhookUrl(merchant.webhookUrl);
    const dispatchTimestamp = Date.now();
    const payloadData = {
      merchantCode: merchant.merchantCode,
      test: true,
      message: 'Fulfillio webhook handshake test',
    };
    const bodyString = JSON.stringify({
      event: 'ping.test_event',
      payload: payloadData,
      timestamp: dispatchTimestamp,
    });
    const signature = crypto
      .createHmac('sha256', plainSecret)
      .update(bodyString)
      .digest('hex');

    let statusCode: number | null = null;
    let responseBody: string | null = null;
    let isSuccess = false;
    let failedReason: string | null = null;

    try {
      const response = await fetch(safeUrl, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'X-Fulfillio-Event': 'ping.test_event',
          'X-Fulfillio-Signature': signature,
          'X-Fulfillio-Timestamp': String(dispatchTimestamp),
          'User-Agent': 'Fulfillio-Webhook-Test/1.0',
        },
        body: bodyString,
        signal: AbortSignal.timeout(8000),
      });

      statusCode = response.status;
      responseBody = (await response.text()).slice(0, 1000);
      isSuccess = response.ok;
      if (!response.ok) {
        failedReason = `Endpoint returned HTTP status ${statusCode}${responseBody ? `: ${responseBody}` : ''}`;
      }
    } catch (err: any) {
      isSuccess = false;
      failedReason = err?.message || 'Webhook test request failed';
    }

    const createdLog = await this.merchantRepository.createWebhookDeliveryLog({
      merchantId: merchant.id,
      event: 'ping.test_event',
      payload: payloadData,
      endpointUrl: safeUrl,
      attempts: 1,
      statusCode,
      responseBody,
      isSuccess,
      failedReason,
      nextRetryAt: null,
    });

    return {
      success: isSuccess,
      deliveryLog: this.serializeWebhookDeliveryLog(createdLog),
    };
  }

  /**
   * Get merchant overview stats
   */
  async getDashboardStats(merchantIdentifier: string) {
    const merchant = await this.merchantRepository.findByIdOrCode(merchantIdentifier);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdentifier}' not found`);
    }
    return this.merchantRepository.getDashboardCounts(merchant.id);
  }
}
