import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { UserRole } from '@fulfillio/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import { BillingRepository } from './billing.repository';
import { BillingEarningsService } from './billing-earnings.service';
import { assertSafeWebOrMediaUrl } from '../../common/utils/url-safety.util';
import {
  DAY_MS,
  VALID_PAYOUT_METHODS,
  computeBalances,
  mapPayoutRequestToDto,
  round2,
} from './billing-helpers';

@Injectable()
export class BillingPayoutsService {
  constructor(
    private readonly repository: BillingRepository,
    private readonly prisma: PrismaService,
    private readonly earningsService: BillingEarningsService,
  ) {}

  async createPayoutRequest(
    merchantIdentifier: string | undefined,
    payload: {
      amount: number;
      method: string;
      provider: string;
      accountNumber: string;
      accountHolder?: string;
      branchName?: string;
      routingNumber?: string;
      remarks?: string;
    },
  ) {
    const merchant = await this.repository.resolveMerchant(merchantIdentifier);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdentifier || 'default'}' not found.`);
    }

    const amount = round2(Number(payload?.amount));
    const minPayout = Number(merchant.minPayoutAmount) || 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Payout amount must be greater than zero.');
    }
    if (amount < minPayout) {
      throw new BadRequestException(`Minimum payout request amount is ৳${minPayout.toLocaleString()}.`);
    }

    const method = String(payload?.method || '').trim().toUpperCase();
    if (!VALID_PAYOUT_METHODS.has(method)) {
      throw new BadRequestException(`Unsupported payout method '${payload?.method}'.`);
    }

    const provider = String(payload?.provider || '').trim();
    const accountNumber = String(payload?.accountNumber || '').trim();
    if (!provider || !accountNumber) {
      throw new BadRequestException('Payout provider and account number are required.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await this.repository.lockMerchantRow(tx, merchant.id);
      await this.earningsService.syncMerchantEarnings(merchant.id, tx);

      const [earnings, payoutRequests, settlements] = await Promise.all([
        this.repository.findMerchantEarnings(merchant.id, tx),
        this.repository.findMerchantPayoutRequests(merchant.id, tx),
        typeof tx.settlement?.findMany === 'function'
          ? tx.settlement.findMany({ where: { merchantId: merchant.id } })
          : Promise.resolve([]),
      ]);

      const balances = computeBalances(earnings, payoutRequests, settlements);
      if (amount > balances.withdrawableTotal) {
        throw new BadRequestException(
          `Requested amount (৳${amount.toLocaleString()}) exceeds your withdrawable balance (৳${balances.withdrawableTotal.toLocaleString()} — Wallet: ৳${balances.availableBalance.toLocaleString()} + Ready to Claim: ৳${balances.readyToClaim.toLocaleString()}).`,
        );
      }

      // If requested amount draws from the Claim stage (or there are negative fee-debit rows),
      // settle negative READY_TO_CLAIM rows first, then promote enough positive READY_TO_CLAIM rows to CLAIMED.
      const autoClaimedIds: string[] = [];
      const readyRows = earnings.filter((e: any) => e.status === 'READY_TO_CLAIM');
      const negativeReadyRows = readyRows.filter((e: any) => Number(e.netAmount) < 0);
      const positiveReadyRows = readyRows
        .filter((e: any) => Number(e.netAmount) >= 0)
        .sort(
          (a: any, b: any) =>
            new Date(a.claimableAt).getTime() - new Date(b.claimableAt).getTime(),
        );

      if (amount > balances.availableBalance || negativeReadyRows.length > 0) {
        let shortfall = round2(amount - balances.rawAvailable);

        for (const row of negativeReadyRows) {
          autoClaimedIds.push(row.id);
          shortfall = round2(shortfall - Number(row.netAmount));
        }

        for (const row of positiveReadyRows) {
          if (shortfall <= 0) break;
          autoClaimedIds.push(row.id);
          shortfall = round2(shortfall - Number(row.netAmount));
        }

        if (autoClaimedIds.length > 0) {
          await tx.orderEarning.updateMany({
            where: { id: { in: autoClaimedIds } },
            data: { status: 'CLAIMED', claimedAt: new Date() },
          });
        }
      }

      const requestCode = `PR-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
      const reqRecord = await tx.payoutRequest.create({
        data: {
          requestCode,
          merchantId: merchant.id,
          amount,
          method: method as any,
          provider,
          accountNumber,
          accountHolder: payload.accountHolder?.trim() || merchant.ownerName || merchant.businessName,
          branchName: payload.branchName?.trim() || undefined,
          routingNumber: payload.routingNumber?.trim() || undefined,
          remarks: payload.remarks?.trim() || undefined,
          status: 'PENDING',
        },
        include: {
          merchant: {
            select: {
              id: true,
              merchantCode: true,
              businessName: true,
              ownerName: true,
            },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          action: 'PAYOUT_REQUESTED',
          entityType: 'PayoutRequest',
          entityId: reqRecord.id,
          newValues: {
            requestCode,
            merchantId: merchant.id,
            amount,
            method,
            provider,
            accountNumber,
            autoClaimedIds,
          },
          notes: `Merchant ${merchant.merchantCode} requested payout of ৳${amount} via ${provider}`,
        },
      });

      await tx.inAppNotification.create({
        data: {
          recipientRole: UserRole.SUPER_ADMIN,
          merchantId: merchant.id,
          title: 'New Merchant Payout Request',
          message: `${merchant.businessName} (${merchant.merchantCode}) requested ৳${amount.toLocaleString()} via ${provider}.`,
          type: 'PAYOUT_REQUESTED',
          linkUrl: '/admin/payouts',
        },
      });

      return reqRecord;
    });

    return mapPayoutRequestToDto(created);
  }

  /**
   * Merchant cancels their own PENDING payout request, freeing the reserved wallet balance.
   */

  async cancelPayoutRequest(idOrCode: string, merchantIdentifier?: string) {
    const merchant = await this.repository.resolveMerchant(merchantIdentifier);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdentifier || 'default'}' not found.`);
    }

    const lookup = await this.repository.findPayoutRequestByIdOrCode(idOrCode);
    if (!lookup) {
      throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
    }
    if (lookup.merchantId !== merchant.id) {
      throw new ForbiddenException('You can only cancel your own payout requests.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Lock merchant then payout request in consistent order to prevent double-withdrawal races
      await this.repository.lockMerchantRow(tx, merchant.id);
      await this.repository.lockPayoutRequestRow(tx, lookup.id);

      const existing = await this.repository.findPayoutRequestByIdOrCode(lookup.id, tx);
      if (!existing) {
        throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
      }
      if (existing.merchantId !== merchant.id) {
        throw new ForbiddenException('You can only cancel your own payout requests.');
      }
      if (existing.status !== 'PENDING') {
        throw new BadRequestException(
          `Only PENDING payout requests can be cancelled (current status: ${existing.status}).`,
        );
      }

      const row = await tx.payoutRequest.update({
        where: { id: existing.id },
        data: { status: 'CANCELLED' },
        include: {
          merchant: {
            select: { id: true, merchantCode: true, businessName: true, ownerName: true },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          action: 'PAYOUT_CANCELLED',
          entityType: 'PayoutRequest',
          entityId: row.id,
          previousValues: { status: existing.status },
          newValues: { status: 'CANCELLED' },
          notes: `Merchant cancelled payout request ${existing.requestCode}`,
        },
      });

      return row;
    });

    return mapPayoutRequestToDto(updated);
  }

  async listPayoutRequests(filters?: {
    merchantId?: string;
    merchantCode?: string;
    status?: string;
    method?: string;
    search?: string;
  }) {
    let resolvedMerchantId: string | undefined;
    const rawIdentifier = (filters?.merchantId || filters?.merchantCode || '').trim();
    if (rawIdentifier && rawIdentifier.toUpperCase() !== 'ALL') {
      const m = await this.repository.resolveMerchant(rawIdentifier);
      if (!m) {
        return {
          items: [],
          stats: {
            totalRequests: 0,
            pendingRequests: 0,
            acceptedRequests: 0,
            paidRequests: 0,
            rejectedRequests: 0,
            cancelledRequests: 0,
            totalPendingAmount: 0,
            totalPaidAmount: 0,
          },
        };
      }
      resolvedMerchantId = m.id;
    }

    const statsWhere = resolvedMerchantId ? { merchantId: resolvedMerchantId } : undefined;
    const payoutDelegate = (this.prisma as any)?.payoutRequest;
    const hasGroupBy = typeof payoutDelegate?.groupBy === 'function';
    const hasLightFindMany = typeof payoutDelegate?.findMany === 'function';

    const filteredPromise = this.repository.findAllPayoutRequests({
      merchantId: resolvedMerchantId,
      status: filters?.status,
      method: filters?.method,
      search: filters?.search,
    });

    const statsPromise = hasGroupBy
      ? payoutDelegate
          .groupBy({
            by: ['status'],
            where: statsWhere,
            _count: { _all: true },
            _sum: { amount: true },
          })
          .then((groups: any[]) => {
            const byStatus = new Map<string, { count: number; amount: number }>();
            let totalRequests = 0;
            for (const g of groups || []) {
              const count = Number(g?._count?._all ?? g?._count ?? 0);
              const amount = Number(g?._sum?.amount ?? 0);
              totalRequests += count;
              byStatus.set(String(g.status), { count, amount });
            }
            const getCount = (s: string) => byStatus.get(s)?.count || 0;
            const getAmount = (s: string) => byStatus.get(s)?.amount || 0;
            return {
              totalRequests,
              pendingRequests: getCount('PENDING'),
              acceptedRequests: getCount('ACCEPTED'),
              paidRequests: getCount('PAID'),
              rejectedRequests: getCount('REJECTED'),
              cancelledRequests: getCount('CANCELLED'),
              totalPendingAmount: round2(getAmount('PENDING') + getAmount('ACCEPTED')),
              totalPaidAmount: round2(getAmount('PAID')),
            };
          })
      : (hasLightFindMany
          ? payoutDelegate.findMany({
              where: statsWhere,
              select: { status: true, amount: true },
            })
          : this.repository.findAllPayoutRequests(statsWhere)
        ).then((all: any[]) => ({
          totalRequests: all.length,
          pendingRequests: all.filter((r) => r.status === 'PENDING').length,
          acceptedRequests: all.filter((r) => r.status === 'ACCEPTED').length,
          paidRequests: all.filter((r) => r.status === 'PAID').length,
          rejectedRequests: all.filter((r) => r.status === 'REJECTED').length,
          cancelledRequests: all.filter((r) => r.status === 'CANCELLED').length,
          totalPendingAmount: round2(
            all
              .filter((r) => r.status === 'PENDING' || r.status === 'ACCEPTED')
              .reduce((s, r) => s + Number(r.amount), 0),
          ),
          totalPaidAmount: round2(
            all.filter((r) => r.status === 'PAID').reduce((s, r) => s + Number(r.amount), 0),
          ),
        }));

    const [filtered, stats] = await Promise.all([filteredPromise, statsPromise]);
    const items = filtered.map((r) => mapPayoutRequestToDto(r));

    return { items, stats };
  }

  async acceptPayoutRequest(idOrCode: string, adminId?: string) {
    const lookup = await this.repository.findPayoutRequestByIdOrCode(idOrCode);
    if (!lookup) {
      throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.repository.lockMerchantRow(tx, lookup.merchantId);
      await this.repository.lockPayoutRequestRow(tx, lookup.id);

      const existing = await this.repository.findPayoutRequestByIdOrCode(lookup.id, tx);
      if (!existing) {
        throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
      }
      if (existing.status !== 'PENDING') {
        throw new BadRequestException(
          `Cannot accept payout request ${existing.requestCode} from status '${existing.status}'.`,
        );
      }

      const row = await tx.payoutRequest.update({
        where: { id: existing.id },
        data: {
          status: 'ACCEPTED',
          reviewedAt: new Date(),
          reviewedByAdminId: adminId,
          rejectionReason: null,
        },
        include: {
          merchant: {
            select: { id: true, merchantCode: true, businessName: true, ownerName: true },
          },
        },
      });

      await tx.inAppNotification.create({
        data: {
          recipientRole: UserRole.MERCHANT,
          merchantId: existing.merchantId,
          title: 'Payout Request Approved',
          message: `Your payout request ${existing.requestCode} for ৳${Number(existing.amount).toLocaleString()} has been approved and queued for transfer.`,
          type: 'PAYOUT_ACCEPTED',
          linkUrl: '/merchant/billing',
        },
      });

      await tx.activityLog.create({
        data: {
          userId: adminId,
          action: 'PAYOUT_ACCEPTED',
          entityType: 'PayoutRequest',
          entityId: row.id,
          previousValues: { status: existing.status },
          newValues: { status: 'ACCEPTED' },
          notes: `Admin accepted payout request ${existing.requestCode}`,
        },
      });

      return row;
    });

    return mapPayoutRequestToDto(updated);
  }

  async rejectPayoutRequest(idOrCode: string, rejectionReason?: string, adminId?: string) {
    const lookup = await this.repository.findPayoutRequestByIdOrCode(idOrCode);
    if (!lookup) {
      throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
    }

    const reason = (rejectionReason || '').trim() || 'Rejected by Finance Admin';

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.repository.lockMerchantRow(tx, lookup.merchantId);
      await this.repository.lockPayoutRequestRow(tx, lookup.id);

      const existing = await this.repository.findPayoutRequestByIdOrCode(lookup.id, tx);
      if (!existing) {
        throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
      }
      if (existing.status !== 'PENDING' && existing.status !== 'ACCEPTED') {
        throw new BadRequestException(
          `Cannot reject payout request ${existing.requestCode} from status '${existing.status}'.`,
        );
      }

      const row = await tx.payoutRequest.update({
        where: { id: existing.id },
        data: {
          status: 'REJECTED',
          rejectionReason: reason,
          reviewedAt: new Date(),
          reviewedByAdminId: adminId,
        },
        include: {
          merchant: {
            select: { id: true, merchantCode: true, businessName: true, ownerName: true },
          },
        },
      });

      await tx.inAppNotification.create({
        data: {
          recipientRole: UserRole.MERCHANT,
          merchantId: existing.merchantId,
          title: 'Payout Request Rejected',
          message: `Payout request ${existing.requestCode} (৳${Number(existing.amount).toLocaleString()}) was rejected: ${reason}. Balance has been restored to your wallet.`,
          type: 'PAYOUT_REJECTED',
          linkUrl: '/merchant/billing',
        },
      });

      await tx.activityLog.create({
        data: {
          userId: adminId,
          action: 'PAYOUT_REJECTED',
          entityType: 'PayoutRequest',
          entityId: row.id,
          previousValues: { status: existing.status },
          newValues: { status: 'REJECTED', rejectionReason: reason },
          notes: `Admin rejected payout request ${existing.requestCode}: ${reason}`,
        },
      });

      return row;
    });

    return mapPayoutRequestToDto(updated);
  }

  async bulkUpdatePayoutRequests(
    ids: string[],
    action: 'ACCEPT' | 'REJECT',
    rejectionReason?: string,
    adminId?: string,
  ) {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new BadRequestException('Select at least one payout request.');
    }

    const results: Array<{ id: string; ok: boolean; error?: string }> = [];
    for (const id of ids) {
      try {
        if (action === 'ACCEPT') {
          await this.acceptPayoutRequest(id, adminId);
        } else {
          await this.rejectPayoutRequest(id, rejectionReason, adminId);
        }
        results.push({ id, ok: true });
      } catch (err: any) {
        results.push({ id, ok: false, error: err?.message || 'Failed' });
      }
    }

    return {
      updatedCount: results.filter((r) => r.ok).length,
      failedCount: results.filter((r) => !r.ok).length,
      results,
    };
  }

  /**
   * Admin settles payout request with MANDATORY Transaction ID + Digital Proof document/screenshot.
   */

  async completePayoutRequest(
    idOrCode: string,
    payload: {
      trxId: string;
      proofDocumentUrl: string;
      proofDocumentName?: string;
      proofDocumentMime?: string;
      proofChannel?: string;
      proofNotes?: string;
      paidByAdminId?: string;
      paidByAdminName?: string;
    },
  ) {
    const lookup = await this.repository.findPayoutRequestByIdOrCode(idOrCode);
    if (!lookup) {
      throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
    }

    const trxId = String(payload?.trxId || '').trim();
    const rawProofUrl = String(payload?.proofDocumentUrl || '').trim();
    if (!trxId) {
      throw new BadRequestException('Transaction ID (TrxID) is required to settle a payout.');
    }
    if (!rawProofUrl) {
      throw new BadRequestException(
        'Digital proof document or payment receipt screenshot is strictly required for every payout.',
      );
    }
    const proofDocumentUrl = assertSafeWebOrMediaUrl(rawProofUrl, 'proofDocumentUrl', {
      allowDataImage: true,
      allowDataPdf: true,
      allowRelativeUploads: true,
    });

    const adminName = payload.paidByAdminName?.trim() || 'Super Admin';

    const { payoutRequest, settlement } = await this.prisma.$transaction(async (tx) => {
      await this.repository.lockMerchantRow(tx, lookup.merchantId);
      await this.repository.lockPayoutRequestRow(tx, lookup.id);

      const existing = await this.repository.findPayoutRequestByIdOrCode(lookup.id, tx);
      if (!existing) {
        throw new NotFoundException(`Payout request '${idOrCode}' not found.`);
      }
      if (existing.status !== 'ACCEPTED' && existing.status !== 'PENDING') {
        throw new BadRequestException(
          `Cannot mark payout request ${existing.requestCode} as PAID from status '${existing.status}'.`,
        );
      }

      // Re-sync earnings and verify no clawback deficit emerged since the payout request was submitted
      await this.earningsService.syncMerchantEarnings(existing.merchantId, tx);
      const [earnings, payoutRequests, settlements] = await Promise.all([
        this.repository.findMerchantEarnings(existing.merchantId, tx),
        this.repository.findMerchantPayoutRequests(existing.merchantId, tx),
        typeof tx.settlement?.findMany === 'function'
          ? tx.settlement.findMany({ where: { merchantId: existing.merchantId } })
          : Promise.resolve([]),
      ]);
      const balances = computeBalances(earnings, payoutRequests, settlements);
      if (balances.clawbackDeficit > 0) {
        throw new BadRequestException(
          `Cannot disburse ${existing.requestCode}: merchant wallet has a clawback deficit of ৳${balances.clawbackDeficit.toLocaleString()} due to recent order returns or refunds.`,
        );
      }

      const paidAt = new Date();
      const amountNum = Number(existing.amount);
      const proofChecksum = createHash('sha256')
        .update(
          `${existing.requestCode}|${existing.merchantId}|${amountNum.toFixed(2)}|${trxId}|${paidAt.toISOString()}|${proofDocumentUrl.slice(0, 256)}`,
        )
        .digest('hex');
      const proofChannel = payload.proofChannel?.trim() || existing.provider;

      const updatedRequest = await tx.payoutRequest.update({
        where: { id: existing.id },
        data: {
          status: 'PAID',
          trxId,
          proofDocumentUrl,
          proofDocumentName: payload.proofDocumentName?.trim() || `proof-${trxId}`,
          proofDocumentMime: payload.proofDocumentMime?.trim() || 'image/jpeg',
          proofChannel,
          proofNotes: payload.proofNotes?.trim() || undefined,
          proofChecksum,
          paidAt,
          paidByAdminId: payload.paidByAdminId,
          paidByAdminName: adminName,
          reviewedAt: existing.reviewedAt || paidAt,
        },
        include: {
          merchant: {
            select: { id: true, merchantCode: true, businessName: true, ownerName: true },
          },
        },
      });

      const settlementRecord = await this.repository.createSettlement(
        {
          merchantId: existing.merchantId,
          payoutRequestId: existing.id,
          transactionRef: trxId,
          paymentMethod: existing.method,
          accountDetails: {
            provider: existing.provider,
            accountNumber: existing.accountNumber,
            accountHolder: existing.accountHolder || existing.merchant?.ownerName,
            branchName: existing.branchName,
            routingNumber: existing.routingNumber,
          },
          proofDocumentUrl,
          proofDocumentName: payload.proofDocumentName?.trim() || `proof-${trxId}`,
          proofDocumentMime: payload.proofDocumentMime?.trim() || 'image/jpeg',
          proofChecksum,
          remarks:
            payload.proofNotes?.trim() ||
            `Disbursed against Payout Request ${existing.requestCode}`,
          cycleStart: existing.requestedAt,
          cycleEnd: paidAt,
          totalCodCollected: amountNum,
          storageFees: 0,
          handlingFees: 0,
          packagingFees: 0,
          netPayout: amountNum,
          isPaid: true,
          paidAt,
        },
        tx,
      );

      await tx.inAppNotification.create({
        data: {
          recipientRole: UserRole.MERCHANT,
          merchantId: existing.merchantId,
          title: 'Payout Disbursed with Digital Proof',
          message: `৳${amountNum.toLocaleString()} has been disbursed for ${existing.requestCode} (TrxID: ${trxId}). Digital proof voucher is now available.`,
          type: 'PAYOUT_PAID',
          linkUrl: '/merchant/billing',
        },
      });

      await tx.activityLog.create({
        data: {
          userId: payload.paidByAdminId,
          action: 'PAYOUT_PAID',
          entityType: 'PayoutRequest',
          entityId: updatedRequest.id,
          previousValues: { status: existing.status },
          newValues: {
            status: 'PAID',
            trxId,
            proofChecksum,
            settlementId: settlementRecord.id,
          },
          notes: `Admin settled payout ${existing.requestCode} (৳${amountNum}) with TrxID ${trxId} and digital proof`,
        },
      });

      return { payoutRequest: updatedRequest, settlement: settlementRecord };
    });

    return {
      payoutRequest: mapPayoutRequestToDto(payoutRequest),
      settlement,
    };
  }

  /**
   * Admin: List all order earnings across merchants (with return-window hold inspection).
   */

  async calculateMerchantSettlement(merchantId: string, grossCod?: number, ordersCount?: number) {
    const merchant = await this.repository.resolveMerchant(merchantId);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantId}' not found.`);
    }

    const baseHandlingRate = Number(merchant.baseHandlingFee) || 50;
    const monthlyStorage = Number(merchant.monthlyStorageFee) || 2500;

    let totalGrossCod = grossCod;
    let count = ordersCount;

    const lastSettlement =
      typeof this.prisma.settlement?.findFirst === 'function'
        ? await this.prisma.settlement.findFirst({
            where: { merchantId: merchant.id, payoutRequestId: null },
            orderBy: { cycleEnd: 'desc' },
          })
        : null;

    if (totalGrossCod === undefined || count === undefined) {
      const delivered = await this.prisma.order.findMany({
        where: {
          merchantId: merchant.id,
          status: 'DELIVERED',
          ...(lastSettlement?.cycleEnd
            ? { deliveredAt: { gt: lastSettlement.cycleEnd } }
            : {}),
        },
        select: { codAmount: true, totalAmount: true },
      });
      totalGrossCod = delivered.reduce(
        (sum, o) => sum + Number(o.codAmount ?? o.totalAmount),
        0,
      );
      count = delivered.length;
    }

    const totalHandlingFees = count * baseHandlingRate;
    const weeklyStorageFees = count > 0 ? Math.round(monthlyStorage / 4) : 0;
    const netPayout = Math.max(0, totalGrossCod - totalHandlingFees - weeklyStorageFees);

    const cycleEnd = new Date();
    const cycleStart = lastSettlement?.cycleEnd
      ? new Date(lastSettlement.cycleEnd)
      : new Date(Date.now() - 7 * DAY_MS);

    return this.repository.createSettlement({
      merchantId: merchant.id,
      cycleStart,
      cycleEnd,
      totalCodCollected: totalGrossCod,
      storageFees: weeklyStorageFees,
      handlingFees: totalHandlingFees,
      netPayout,
    });
  }

  async recordDisbursement(data: {
    merchantId: string;
    amount: number;
    paymentMethod?: string;
    paidAt?: Date;
    notes?: string;
    trxId?: string;
    proofDocumentUrl?: string;
    proofDocumentName?: string;
    proofDocumentMime?: string;
  }) {
    const merchant = await this.repository.resolveMerchant(data.merchantId);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${data.merchantId}' not found.`);
    }

    const amount = round2(Number(data.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Disbursement amount must be a positive number greater than zero.');
    }

    const rawProofUrl =
      typeof data.proofDocumentUrl === 'string' ? data.proofDocumentUrl.trim() : '';
    const safeProofUrl = rawProofUrl
      ? assertSafeWebOrMediaUrl(rawProofUrl, 'proofDocumentUrl', {
          allowDataImage: true,
          allowDataPdf: true,
          allowRelativeUploads: true,
        })
      : undefined;

    const txDate = data.paidAt || new Date();
    const trxId = (data.trxId || '').trim() || `DISB-${Date.now()}`;
    const proofChecksum = safeProofUrl
      ? createHash('sha256')
          .update(`${merchant.id}|${amount.toFixed(2)}|${trxId}|${txDate.toISOString()}`)
          .digest('hex')
      : undefined;

    return this.repository.createSettlement({
      merchantId: merchant.id,
      transactionRef: trxId,
      paymentMethod: data.paymentMethod || 'BANK_TRANSFER',
      proofDocumentUrl: safeProofUrl,
      proofDocumentName: data.proofDocumentName,
      proofDocumentMime: data.proofDocumentMime,
      proofChecksum,
      remarks: data.notes,
      cycleStart: txDate,
      cycleEnd: txDate,
      totalCodCollected: amount,
      storageFees: 0,
      handlingFees: 0,
      packagingFees: 0,
      netPayout: amount,
      isPaid: true,
      paidAt: txDate,
    });
  }

  async getSettlementHistory(merchantIdentifier?: string) {
    let resolvedId: string | undefined;
    const cleanId = (merchantIdentifier || '').trim();
    if (cleanId && cleanId.toUpperCase() !== 'ALL') {
      const m = await this.repository.resolveMerchant(cleanId);
      if (!m) {
        return [];
      }
      resolvedId = m.id;
    }

    await this.earningsService.syncMerchantEarnings(resolvedId);
    const settlements = await this.repository.getMerchantSettlements(resolvedId);

    return settlements.map((s: any) => {
      const pr = s.payoutRequest;
      const acc =
        (s.accountDetails as Record<string, any>) ||
        (s.merchant?.payoutAccount as Record<string, any>) ||
        {};
      const method = s.paymentMethod || pr?.method || acc.method || 'BANK_TRANSFER';
      return {
        id: s.id,
        payoutRequestId: s.payoutRequestId || pr?.id || undefined,
        requestCode: pr?.requestCode || undefined,
        transactionRef: s.transactionRef || pr?.trxId || `SET-${s.id.slice(0, 8).toUpperCase()}`,
        merchantId: s.merchantId,
        merchantCode: s.merchant?.merchantCode || '',
        merchantName: s.merchant?.businessName || 'Merchant',
        ownerName: s.merchant?.ownerName || 'Store Owner',
        paymentMethod: method,
        accountDetails: {
          provider: acc.provider || pr?.provider || 'Bank / MFS',
          accountNumber: acc.accountNumber || pr?.accountNumber || acc.bkashMerchantNumber || '',
          accountHolder:
            acc.accountHolder || pr?.accountHolder || s.merchant?.ownerName || 'Store Owner',
        },
        totalCodCollected: Number(s.totalCodCollected),
        storageFees: Number(s.storageFees),
        handlingFees: Number(s.handlingFees),
        packagingFees: Number(s.packagingFees),
        netPayout: Number(s.netPayout),
        isPaid: Boolean(s.isPaid),
        paidAt: s.paidAt ? new Date(s.paidAt).toISOString() : pr?.paidAt ? new Date(pr.paidAt).toISOString() : undefined,
        createdAt: new Date(s.createdAt).toISOString(),
        proofDocumentUrl: s.proofDocumentUrl || pr?.proofDocumentUrl || undefined,
        proofDocumentName: s.proofDocumentName || pr?.proofDocumentName || undefined,
        proofDocumentMime: s.proofDocumentMime || pr?.proofDocumentMime || undefined,
        proofChannel: pr?.proofChannel || undefined,
        proofNotes: pr?.proofNotes || s.remarks || undefined,
        proofChecksum: s.proofChecksum || pr?.proofChecksum || undefined,
        paidByAdminName: pr?.paidByAdminName || 'Super Admin',
        remarks: s.remarks || pr?.proofNotes || undefined,
      };
    });
  }

  async markSettlementPaid(settlementId: string) {
    return this.repository.markSettlementAsPaid(settlementId);
  }
}
