import { authorizedPortalFetch, getActiveMerchantSession } from '@/lib/warehouseSync';
import { buildCourierTrackingLink } from '@fulfillio/contracts';
import {
  extractPendingEditFromApiProduct,
  ProductRevisionSnapshot,
} from '@/lib/productRevision';
import {
  MerchantAsnRecord,
  MerchantOrderItem,
  OrderLineItem,
  MerchantProductItem,
  MerchantProfileData,
  ResellerMemo,
  MerchantApiKeyDto,
  MerchantApiKeyListResponseDto,
  MerchantApiKeySecretResponseDto,
  MerchantWebhookConfigDto,
  MerchantWebhookDeliveryLogDto,
  CreateMerchantApiKeyResponseDto,
  RotateMerchantApiKeyResponseDto,
  DeleteMerchantApiKeyResponseDto,
  MerchantWebhookSecretResponseDto,
  SaveMerchantWebhookResponseDto,
  RotateMerchantWebhookSecretResponseDto,
  TestWebhookPingResponseDto,
} from './types';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result) {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read selected file as Data URL.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function resolveMerchantCode(override?: string): string {
  if (override && override.trim()) {
    return override.trim().toUpperCase();
  }
  const session = typeof window !== 'undefined' ? getActiveMerchantSession() : null;
  return (session?.merchantCode || '').trim().toUpperCase();
}

async function parseErrorMessage(res: Response): Promise<string> {
  let errMessage = `HTTP ${res.status}`;
  try {
    const errData = await res.json();
    if (errData?.message) {
      errMessage = Array.isArray(errData.message)
        ? errData.message.join(', ')
        : String(errData.message);
    }
  } catch {
    // ignore JSON parse failure
  }
  return errMessage;
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  merchantCodeOverride?: string,
  timeoutMs = 12000
): Promise<T> {
  const merchantCode = resolveMerchantCode(merchantCodeOverride);
  if (!merchantCode) {
    throw new Error('No active merchant session found. Please sign in again.');
  }

  const res = await authorizedPortalFetch(`${API_BASE}${endpoint}`, {
    ...options,
    portal: 'merchant',
    timeoutMs,
    headers: {
      'Content-Type': 'application/json',
      'x-merchant-code': merchantCode,
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errMessage = await parseErrorMessage(res);
    throw new Error(errMessage);
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  return (await res.json()) as T;
}

function mapServerProfile(remote: any, code: string): MerchantProfileData {
  const session = typeof window !== 'undefined' ? getActiveMerchantSession() : null;
  const rawPayout = remote?.payoutAccount || {};
  const hasCoords = Boolean(
    String(rawPayout.accountNumber || '').trim() ||
      String(rawPayout.bkashMerchantNumber || '').trim() ||
      String(rawPayout.bkashNumber || '').trim()
  );

  return {
    ...remote,
    merchantCode: remote?.merchantCode || code,
    personalAddress: remote?.personalAddress?.trim() || '',
    kycData: remote?.kycData || {
      tradeLicenseNo: '',
      nidNumber: '',
      verificationStatus: 'UNVERIFIED',
    },
    storeName: remote?.storeName || remote?.businessName || session?.storeName || '',
    ownerName: remote?.ownerName || session?.ownerName || remote?.businessName || '',
    email: remote?.email || session?.email || '',
    phone: remote?.phone || '',
    location: remote?.location || '',
    logoUrl: remote?.logoUrl || undefined,
    baseHandlingFee:
      remote?.baseHandlingFee !== undefined ? Number(remote.baseHandlingFee) : 45,
    payoutMethod: remote?.payoutMethod || 'Bank Transfer / bKash',
    payoutSchedule: remote?.payoutSchedule || rawPayout.frequency || 'Weekly',
    payoutAccount: {
      provider: rawPayout.provider || '',
      accountHolder: rawPayout.accountHolder || remote?.ownerName || '',
      accountNumber: rawPayout.accountNumber || '',
      branchName: rawPayout.branchName || '',
      routingNumber: rawPayout.routingNumber || '',
      bkashMerchantNumber: rawPayout.bkashMerchantNumber || rawPayout.bkashNumber || '',
      chequeLeafUrl: rawPayout.chequeLeafUrl || '',
      frequency: rawPayout.frequency || 'Weekly',
      status: hasCoords
        ? rawPayout.status || 'PENDING_REVIEW'
        : rawPayout.status === 'REJECTED'
          ? 'REJECTED'
          : 'UNVERIFIED',
      rejectionReason: rawPayout.rejectionReason || undefined,
      submittedAt: rawPayout.submittedAt,
      updatedAt: rawPayout.updatedAt || rawPayout.submittedAt,
      verifiedAt: rawPayout.verifiedAt,
    },
    socialChannels: Array.isArray(remote?.socialChannels) ? remote.socialChannels : [],
  } as MerchantProfileData;
}

function mapServerMemo(m: any, fallbackCode?: string): ResellerMemo {
  const cfg = m?.layout || m?.designConfig || {};
  return {
    id: m.id,
    code: m.memoCode || m.code,
    name: m.name || 'Branded Slip',
    resellerName: cfg?.resellerName || cfg?.header?.storeName || m.name || '',
    phone: cfg?.phone || cfg?.header?.phone || '',
    address: cfg?.address || cfg?.header?.address || '',
    note: String(
      cfg?.note || cfg?.footer?.note || cfg?.footer?.terms || cfg?.footer?.thankYouMessage || ''
    ).trim(),
    logoUrl: cfg?.logoUrl || cfg?.header?.logoUrl || undefined,
    accentColor: cfg?.accentColor,
    paperSize: cfg?.paperSize || 'THERMAL_4X6',
    isDefault: Boolean(m.isDefault),
    created: m.createdAt
      ? new Date(m.createdAt).toLocaleDateString()
      : new Date().toLocaleDateString(),
    merchantCode: m.merchant?.merchantCode || fallbackCode,
    merchantName: m.merchant?.businessName || undefined,
  };
}

export const merchantApi = {
  async getProfile(merchantCode?: string): Promise<MerchantProfileData> {
    const code = resolveMerchantCode(merchantCode);
    const remote = await apiRequest<any>(
      `/merchants/profile?merchantCode=${encodeURIComponent(code)}`,
      {},
      code
    );
    if (!remote || !remote.merchantCode) {
      throw new Error('Failed to load merchant profile from server.');
    }
    return mapServerProfile(remote, code);
  },

  async updateProfile(
    updates: Partial<MerchantProfileData>,
    merchantCode?: string
  ): Promise<MerchantProfileData> {
    const code = resolveMerchantCode(updates.merchantCode || merchantCode);
    const payload = {
      ...updates,
      merchantCode: code,
      ...(updates.storeName ? { businessName: updates.storeName } : {}),
    };
    const remote = await apiRequest<any>(
      '/merchants/profile',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      code
    );
    const merged = remote?.merchant
      ? {
          ...remote.merchant,
          ...(remote.payoutAccount ? { payoutAccount: remote.payoutAccount } : {}),
          ...(remote.kycData ? { kycData: remote.kycData } : {}),
        }
      : remote;
    return mapServerProfile(merged, code);
  },

  async uploadDocument(file: File, merchantCode?: string): Promise<string | null> {
    const base64Data = await readFileAsDataUrl(file);
    const remote = await apiRequest<{ url: string }>(
      '/merchants/profile/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          fileType: file.type || 'application/octet-stream',
          base64Data,
        }),
      },
      merchantCode
    );
    return remote?.url || null;
  },

  async getProducts(merchantCode?: string): Promise<MerchantProductItem[]> {
    const code = resolveMerchantCode(merchantCode);
    const remote = await apiRequest<any[]>(
      `/inventory/products?merchantCode=${encodeURIComponent(code)}`,
      {},
      code
    );
    if (!Array.isArray(remote)) {
      return [];
    }

    return remote.map((p) => {
      const variants = p.variants || [];
      const rawStatus = String(p.status || p.lifecycleStatus || '').trim().toUpperCase();
      const isStocked = [
        'IN_STOCK',
        'STOCKED',
        'STOCK_STORED',
        'APPROVED',
        'PUBLISHED',
        'ACTIVE',
      ].includes(rawStatus);
      const computeVariantStock = (v: any) => {
        const invItems = Array.isArray(v?.inventoryItems) ? v.inventoryItems : [];
        const phys = invItems.reduce(
          (sum: number, ii: any) => sum + (Number(ii?.quantityAvailable) || 0),
          0
        );
        const resv = invItems.reduce(
          (sum: number, ii: any) => sum + (Number(ii?.quantityReserved) || 0),
          0
        );
        const decl = Number(v?.attributes?.declaredStock ?? v?.attributes?.stock ?? 0);
        // For approved/stocked products, ALWAYS trust physical warehouse inventory_items (0 if missing)
        // so the UI never displays phantom declaredStock that backend stock reservation will reject.
        const usePhysical = isStocked || (invItems.length > 0 && (phys > 0 || resv > 0));
        return usePhysical ? phys : decl;
      };
      const totalStock = variants.reduce(
        (sum: number, v: any) => sum + computeVariantStock(v),
        0
      );
      const totalReserved = variants.reduce(
        (sum: number, v: any) =>
          sum +
          (Array.isArray(v?.inventoryItems)
            ? v.inventoryItems.reduce(
                (binSum: number, ii: any) => binSum + (Number(ii?.quantityReserved) || 0),
                0
              )
            : 0),
        0
      );
      const firstVariant = variants[0];
      const minPrice =
        variants.length > 0
          ? Math.min(...variants.map((v: any) => Number(v.price) || 0))
          : 0;
      const maxPrice =
        variants.length > 0
          ? Math.max(...variants.map((v: any) => Number(v.price) || 0))
          : 0;

      const colorSet = new Set<string>();
      const sizeSet = new Set<string>();
      const colorMap = new Map<
        string,
        { id: string; name: string; hex: string; imageUrl?: string; sizes: string[] }
      >();

      const variantsList = variants.map((v: any) => {
        const colorName = v.attributes?.color || v.title?.split('/')[0]?.trim() || '';
        const sizeName = v.attributes?.size || v.title?.split('/')[1]?.trim() || '';
        const colorHex = v.attributes?.hex || '#111827';
        const variantImg = v.imageUrl || v.attributes?.imageUrl;
        if (colorName) colorSet.add(colorName);
        if (sizeName) sizeSet.add(sizeName);

        if (colorName && !colorMap.has(colorName)) {
          colorMap.set(colorName, {
            id: `c-${colorMap.size + 1}`,
            name: colorName,
            hex: colorHex,
            imageUrl: variantImg,
            sizes: [],
          });
        } else if (
          colorName &&
          variantImg &&
          colorMap.has(colorName) &&
          !colorMap.get(colorName)!.imageUrl
        ) {
          colorMap.get(colorName)!.imageUrl = variantImg;
        }
        if (colorName && sizeName && colorMap.has(colorName)) {
          const entry = colorMap.get(colorName)!;
          if (!entry.sizes.includes(sizeName)) entry.sizes.push(sizeName);
        }

        const vStock = computeVariantStock(v);
        return {
          id: v.id,
          variantSku: v.sku,
          price: Number(v.price) || 0,
          color: colorName,
          size: sizeName,
          imageUrl: variantImg,
          attributeName: v.attributes?.attributeName,
          attributeValue: v.attributes?.attributeValue,
          stock: vStock,
        };
      });

      const storedColors = variants[0]?.attributes?.allColors;
      const validVariantColorKeys = new Set(
        Array.from(colorMap.keys()).map((k) => k.trim().toLowerCase())
      );
      const mergedColorMap = new Map<
        string,
        { id: string; name: string; hex: string; imageUrl?: string; sizes: string[] }
      >();
      if (Array.isArray(storedColors) && storedColors.length > 0) {
        for (const sc of storedColors) {
          const scKey = String(sc?.name || '').trim().toLowerCase();
          if (
            sc?.name &&
            (validVariantColorKeys.size === 0 || validVariantColorKeys.has(scKey))
          ) {
            mergedColorMap.set(scKey, {
              id: sc.id || `c-${mergedColorMap.size + 1}`,
              name: sc.name,
              hex: sc.hex || '#111827',
              imageUrl: sc.imageUrl,
              sizes: Array.isArray(sc.sizes) ? [...sc.sizes] : [],
            });
          }
        }
      }
      for (const cm of colorMap.values()) {
        const key = cm.name.toLowerCase();
        if (!mergedColorMap.has(key)) {
          mergedColorMap.set(key, cm);
        } else {
          const existingEntry = mergedColorMap.get(key)!;
          for (const sz of cm.sizes) {
            if (!existingEntry.sizes.includes(sz)) {
              existingEntry.sizes.push(sz);
            }
          }
          if (!existingEntry.imageUrl && cm.imageUrl) {
            existingEntry.imageUrl = cm.imageUrl;
          }
        }
      }
      const colors =
        mergedColorMap.size > 0
          ? Array.from(mergedColorMap.values())
          : p.attributes?.colors || [];
      const sizes = Array.from(
        new Set([...(p.attributes?.sizes || []), ...Array.from(sizeSet)])
      );

      const price = minPrice || Number(firstVariant?.price) || 0;
      const costPrice =
        p.purchasePrice !== undefined && p.purchasePrice !== null
          ? Number(p.purchasePrice)
          : Math.round(price * 0.52);
      const profit = price - costPrice;
      const profitMargin = price > 0 ? Math.round((profit / price) * 100) : 0;
      const revisionMeta = extractPendingEditFromApiProduct(p);

      const dbStatus = (p.status || '').trim().toUpperCase();
      const lifecycleStatus = (p.lifecycleStatus || '').trim().toUpperCase();
      const rawBin =
        firstVariant?.defaultBinCode &&
        firstVariant.defaultBinCode !== 'Pending Approval' &&
        firstVariant.defaultBinCode !== 'Assigned on intake'
          ? firstVariant.defaultBinCode
          : (variants[0]?.attributes as any)?.bin || (firstVariant?.attributes as any)?.bin;

      const isDraft = dbStatus === 'DRAFT';
      const isRejected = !isDraft && (dbStatus === 'REJECTED' || lifecycleStatus === 'REJECTED');
      const isPending =
        !isDraft &&
        !isRejected &&
        (dbStatus === 'PENDING_APPROVAL' ||
          (!dbStatus &&
            (!rawBin || rawBin === 'Pending Approval' || rawBin === 'Assigned on intake')));
      const isStockStored =
        !isDraft &&
        !isRejected &&
        !isPending &&
        (dbStatus === 'STOCK_STORED' || dbStatus === 'APPROVED' || dbStatus === 'PUBLISHED');

      const hasValidBin =
        Boolean(rawBin) &&
        rawBin !== 'Pending Approval' &&
        rawBin !== 'Assigned on intake';
      const resolvedBin = hasValidBin
        ? rawBin
        : isStockStored
          ? 'A-01-02'
          : 'Pending Approval';
      const resolvedStatus = isDraft
        ? ('DRAFT' as const)
        : isRejected
          ? ('REJECTED' as const)
          : isPending
            ? ('PENDING_APPROVAL' as const)
            : ('STOCK_STORED' as const);

      return {
        id: p.id,
        title: p.title,
        variantLabel:
          variants.length > 1
            ? `${variants.length} Variants`
            : firstVariant?.title || 'Standard',
        sku: p.baseSku,
        barcode: firstVariant?.barcode || '',
        stock: totalStock,
        stockAccepted: resolvedStatus === 'STOCK_STORED',
        rejectionReason: p.rejectionReason || undefined,
        qcInspectionNotes: p.qcInspectionNotes || undefined,
        declaredStock:
          p.declaredStock !== undefined && p.declaredStock !== null
            ? Number(p.declaredStock)
            : undefined,
        acceptedStock:
          p.acceptedStock !== undefined && p.acceptedStock !== null
            ? Number(p.acceptedStock)
            : undefined,
        approvedAt: p.approvedAt || undefined,
        stockStatus:
          resolvedStatus === 'STOCK_STORED'
            ? totalStock > 0
              ? ('IN_STOCK' as const)
              : ('OUT_OF_STOCK' as const)
            : undefined,
        reserved: totalReserved,
        price,
        costPrice,
        profit,
        profitMargin,
        minPrice,
        maxPrice,
        bin: resolvedBin,
        status: resolvedStatus,
        editState: revisionMeta.editState,
        pendingEdit: revisionMeta.pendingEdit,
        lastEditRejectionReason: revisionMeta.lastEditRejectionReason,
        isSuspended: Boolean(p.isSuspended),
        imageUrl: p.imageUrl,
        images: p.images && p.images.length > 0 ? p.images : p.imageUrl ? [p.imageUrl] : [],
        description: p.description,
        category: variants[0]?.attributes?.category || p.attributes?.category || 'Fashion',
        subcategory:
          variants[0]?.attributes?.subcategory || p.attributes?.subcategory || 'Apparel',
        productType:
          ((variants[0]?.attributes?.productType || p.attributes?.productType) as any) ||
          'FASHION',
        keyFeatures: variants[0]?.attributes?.keyFeatures || p.attributes?.keyFeatures || [],
        colors:
          colors.length > 0
            ? colors
            : [{ id: 'c-1', name: 'Standard', hex: '#111827', sizes: Array.from(sizeSet) }],
        sizes: sizes.length > 0 ? sizes : ['S', 'M', 'L', 'XL'],
        variantsList,
        totalOrders: 0,
      };
    });
  },

  async getOrders(merchantCode?: string): Promise<MerchantOrderItem[]> {
    const code = resolveMerchantCode(merchantCode);
    const remote = await apiRequest<{ items: any[] }>(
      `/orders?merchantCode=${encodeURIComponent(code)}`,
      {},
      code
    );
    const rawItems = Array.isArray(remote?.items) ? remote.items : [];
    const filtered = rawItems.filter((o) => {
      const orderMCode = o.merchant?.merchantCode || o.merchantCode;
      return !orderMCode || orderMCode.toUpperCase() === code.toUpperCase();
    });

    return filtered.map((o) => {
      const itemNames =
        o.items && o.items.length > 0
          ? o.items
              .map((it: any) => {
                const title =
                  it.productTitle ||
                  it.variant?.product?.title ||
                  it.variant?.title ||
                  'Product';
                const label =
                  it.variantLabel ||
                  (it.variant?.title && it.variant.title !== title ? it.variant.title : '');
                return `${title}${label ? ` (${label})` : ''} x ${it.quantity}`;
              })
              .join(', ')
          : 'Ordered Items';
      const totalQty =
        o.items && o.items.length > 0
          ? o.items.reduce((sum: number, it: any) => sum + (it.quantity || 1), 0)
          : 1;

      const mappedLineItems: OrderLineItem[] = (o.items || []).map((it: any) => ({
        id: it.variant?.productId || it.productId || it.variantId || it.id || 'item-1',
        productId: it.variant?.productId || it.productId || undefined,
        variantId: it.variantId || it.variant?.id || undefined,
        title:
          it.productTitle || it.variant?.product?.title || it.variant?.title || 'Product',
        variant: it.variantLabel || it.variant?.title || 'Standard',
        color: it.variant?.attributes?.color || undefined,
        size: it.variant?.attributes?.size || undefined,
        sku: it.sku || it.variant?.sku || '',
        price: Number(it.unitPrice) || 0,
        quantity: it.quantity || 1,
        total: (Number(it.unitPrice) || 0) * (it.quantity || 1),
        imageUrl: it.variant?.imageUrl || it.variant?.product?.imageUrl || '',
      }));

      const cleanId = String(o.id || o.orderNumber || o.externalOrderId || '')
        .replace(/^#/, '')
        .trim();
      const cleanOrderNum = String(o.orderNumber || o.externalOrderId || o.id || '')
        .replace(/^#/, '')
        .trim();

      return {
        id: cleanId,
        orderNumber: cleanOrderNum,
        date: new Date(o.createdAt).toLocaleDateString(),
        customer: o.customerName || 'Customer',
        phone: o.customerPhone || '',
        address: o.customerAddress || '',
        city: o.city || undefined,
        notes: o.notes || undefined,
        personalNote: o.personalNote || undefined,
        courierNote: o.courierNote || undefined,
        productId:
          o.items?.[0]?.variant?.productId ||
          o.items?.[0]?.productId ||
          o.items?.[0]?.variantId ||
          '',
        items: itemNames,
        qty: totalQty,
        amount: Number(o.totalAmount) || Number(o.codAmount) || 0,
        subtotal: Number(o.subtotal) || Number(o.totalAmount) || 0,
        deliveryFee: Number(o.deliveryFee) || 0,
        discount: Number(o.discount) || 0,
        advancePayment: Number(o.advancePayment) || 0,
        codAmount: Number(o.codAmount) || 0,
        memoCode: o.memoCode || 'MEMO-DEFAULT',
        status: o.status,
        courier: (() => {
          const upper = String(o.courierProvider || '').toUpperCase();
          if (upper === 'STEADFAST') return 'Steadfast';
          if (upper === 'PATHAO') return 'Pathao';
          if (upper === 'REDX') return 'RedX';
          return '';
        })(),
        courierStatus: o.courierDeliveryStatus || undefined,
        trackingId: o.trackingCode || undefined,
        consignmentId: o.consignmentId || undefined,
        trackingLink:
          o.courierTrackingLink ||
          buildCourierTrackingLink(o.courierProvider, o.trackingCode) ||
          undefined,
        paymentMethod: o.paymentMethod || 'Cash on Delivery',
        paymentStatus:
          (o.paymentStatus as any) || (Number(o.codAmount) === 0 ? 'Paid' : 'Unpaid'),
        advancePaymentMethod: o.advancePaymentMethod,
        advanceTrxId: o.advanceTrxId,
        lineItems: mappedLineItems,
        timeline: (Array.isArray(o.timeline) ? o.timeline : null) || [
          {
            title: 'Order Placed',
            description: 'Order registered in PostgreSQL database',
            timestamp: new Date(o.createdAt).toLocaleTimeString(),
            isCompleted: true,
          },
        ],
      };
    });
  },

  async getMemos(merchantCode?: string): Promise<ResellerMemo[]> {
    const code = resolveMerchantCode(merchantCode);
    const remote = await apiRequest<any[]>('/memos', {}, code);
    if (!Array.isArray(remote)) {
      return [];
    }
    return remote.map((m) => mapServerMemo(m, code));
  },

  async createMemo(
    memo: ResellerMemo,
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: ResellerMemo; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    const cleanNote = (memo.note || '').trim();
    const payload = {
      memoCode: memo.code,
      name: memo.name,
      note: cleanNote,
      isDefault: Boolean(memo.isDefault),
      layout: {
        resellerName: memo.resellerName,
        phone: memo.phone,
        address: memo.address,
        note: cleanNote,
        logoUrl: memo.logoUrl,
        accentColor: memo.accentColor,
        paperSize: memo.paperSize || 'THERMAL_4X6',
        header: {
          showLogo: Boolean(memo.logoUrl),
          logoUrl: memo.logoUrl,
          storeName: memo.resellerName || memo.name,
          phone: memo.phone,
          address: memo.address,
        },
        fields: {
          showBarcode: true,
          showCustomerNotes: true,
          showSKU: true,
          showUnitPrice: true,
          showTaxTotal: false,
        },
        footer: {
          note: cleanNote,
          thankYouMessage: cleanNote,
        },
      },
    };
    try {
      const created = await apiRequest<any>(
        '/memos',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        code,
        15000
      );
      return { ok: true, data: mapServerMemo(created, code) };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to save memo template.' };
    }
  },

  async updateMemo(
    id: string,
    memo: Partial<ResellerMemo>,
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: ResellerMemo; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    const cleanNote = (memo.note || '').trim();
    const payload = {
      name: memo.name,
      note: cleanNote,
      ...(typeof memo.isDefault === 'boolean' ? { isDefault: memo.isDefault } : {}),
      layout: {
        resellerName: memo.resellerName,
        phone: memo.phone,
        address: memo.address,
        note: cleanNote,
        logoUrl: memo.logoUrl ?? '',
        accentColor: memo.accentColor,
        paperSize: memo.paperSize || 'THERMAL_4X6',
        header: {
          showLogo: Boolean(memo.logoUrl),
          logoUrl: memo.logoUrl ?? '',
          storeName: memo.resellerName || memo.name,
          phone: memo.phone,
          address: memo.address,
        },
        fields: {
          showBarcode: true,
          showCustomerNotes: true,
          showSKU: true,
          showUnitPrice: true,
          showTaxTotal: false,
        },
        footer: {
          note: cleanNote,
          thankYouMessage: cleanNote,
        },
      },
    };
    try {
      const updated = await apiRequest<any>(
        `/memos/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
        code,
        15000
      );
      return { ok: true, data: mapServerMemo(updated, code) };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update memo template.' };
    }
  },

  async setDefaultMemo(
    id: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      await apiRequest<any>(
        `/memos/${encodeURIComponent(id)}/default`,
        { method: 'PATCH' },
        code
      );
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update default memo.' };
    }
  },

  async deleteMemo(
    id: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      await apiRequest<any>(
        `/memos/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        code
      );
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to delete memo template.' };
    }
  },

  async getInboundAsns(merchantCode?: string): Promise<MerchantAsnRecord[]> {
    const code = resolveMerchantCode(merchantCode);
    const remote = await apiRequest<any[]>('/inbound', {}, code);
    if (!Array.isArray(remote)) {
      return [];
    }
    return remote.map((s) => ({
      id: s.id,
      asnCode: s.asnCode,
      carrierName: s.carrierName || 'Courier',
      trackingRef: s.trackingReference || s.trackingNumber || '',
      expectedArrivalDate: s.expectedArrivalDate
        ? new Date(s.expectedArrivalDate).toISOString().split('T')[0]
        : '',
      status: s.status,
      notes: s.notes,
      createdAt: new Date(s.createdAt).toLocaleDateString(),
      items: (s.items || []).map((it: any) => ({
        sku: it.variant?.sku || it.variantId,
        title: it.variant?.title || 'Shipment SKU',
        expectedQty: it.expectedQuantity,
        receivedGoodQty: it.receivedGoodQuantity,
        receivedDamagedQty: it.receivedDamagedQuantity,
        binCode: it.assignedBinCode,
      })),
    }));
  },

  async createInboundAsn(
    asn: Partial<MerchantAsnRecord>,
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    const payload = {
      carrierName: asn.carrierName,
      trackingReference: asn.trackingRef,
      expectedArrivalDate: asn.expectedArrivalDate,
      notes: asn.notes,
      items: (asn.items || []).map((it) => ({
        variantId: it.variantId || it.sku,
        expectedQuantity: it.expectedQty,
        assignedBinCode: it.binCode,
      })),
    };
    try {
      const data = await apiRequest<any>(
        '/inbound',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        code
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to create inbound ASN.' };
    }
  },

  async updateOrderStatus(
    id: string,
    status: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanId = (id || '').replace(/^#/, '').trim();
    try {
      await apiRequest<any>(
        `/orders/${encodeURIComponent(cleanId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
        merchantCode
      );
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update order status.' };
    }
  },

  async cancelOrder(
    id: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanId = (id || '').replace(/^#/, '').trim();
    try {
      await apiRequest<any>(
        `/orders/${encodeURIComponent(cleanId)}/cancel`,
        { method: 'POST' },
        merchantCode
      );
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to cancel order.' };
    }
  },

  async getApiKeys(merchantCode?: string): Promise<MerchantApiKeyListResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<MerchantApiKeyListResponseDto>(
      `/auth/api-keys?merchantCode=${encodeURIComponent(code)}`,
      {},
      code
    );
  },

  async createApiKey(
    payload: { name?: string; expiresInDays?: number | null },
    merchantCode?: string
  ): Promise<CreateMerchantApiKeyResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<CreateMerchantApiKeyResponseDto>(
      '/auth/api-keys',
      {
        method: 'POST',
        body: JSON.stringify({
          ...(payload.name?.trim() ? { name: payload.name.trim() } : {}),
          expiresInDays: payload.expiresInDays ?? null,
          merchantCode: code,
        }),
      },
      code
    );
  },

  async revealApiKey(
    keyId: string,
    merchantCode?: string
  ): Promise<MerchantApiKeySecretResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<MerchantApiKeySecretResponseDto>(
      `/auth/api-keys/${encodeURIComponent(keyId)}/reveal?merchantCode=${encodeURIComponent(code)}`,
      {},
      code
    );
  },

  async rotateApiKey(
    keyId: string,
    merchantCode?: string
  ): Promise<RotateMerchantApiKeyResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<RotateMerchantApiKeyResponseDto>(
      `/auth/api-keys/${encodeURIComponent(keyId)}/rotate?merchantCode=${encodeURIComponent(code)}`,
      { method: 'POST' },
      code
    );
  },

  async revokeApiKey(
    keyId: string,
    merchantCode?: string
  ): Promise<MerchantApiKeyDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<MerchantApiKeyDto>(
      `/auth/api-keys/${encodeURIComponent(keyId)}/revoke?merchantCode=${encodeURIComponent(code)}`,
      { method: 'PATCH' },
      code
    );
  },

  async deleteApiKey(
    keyId: string,
    merchantCode?: string
  ): Promise<DeleteMerchantApiKeyResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<DeleteMerchantApiKeyResponseDto>(
      `/auth/api-keys/${encodeURIComponent(keyId)}?merchantCode=${encodeURIComponent(code)}`,
      { method: 'DELETE' },
      code
    );
  },

  async getWebhookConfig(merchantCode?: string): Promise<MerchantWebhookConfigDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<MerchantWebhookConfigDto>(
      `/merchants/webhooks?merchantCode=${encodeURIComponent(code)}`,
      {},
      code
    );
  },

  async revealWebhookSecret(merchantCode?: string): Promise<MerchantWebhookSecretResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<MerchantWebhookSecretResponseDto>(
      `/merchants/webhooks/secret?merchantCode=${encodeURIComponent(code)}`,
      {},
      code
    );
  },

  async saveWebhookConfig(
    webhookUrl: string,
    rotateSecret = false,
    merchantCode?: string
  ): Promise<SaveMerchantWebhookResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<SaveMerchantWebhookResponseDto>(
      '/merchants/webhooks',
      {
        method: 'POST',
        body: JSON.stringify({
          webhookUrl,
          rotateSecret,
          merchantCode: code,
        }),
      },
      code
    );
  },

  async rotateWebhookSecret(
    merchantCode?: string
  ): Promise<RotateMerchantWebhookSecretResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<RotateMerchantWebhookSecretResponseDto>(
      '/merchants/webhooks/rotate-secret',
      {
        method: 'POST',
        body: JSON.stringify({ merchantCode: code }),
      },
      code
    );
  },

  async getWebhookLogs(
    merchantCode?: string,
    limit = 25
  ): Promise<MerchantWebhookDeliveryLogDto[]> {
    const code = resolveMerchantCode(merchantCode);
    const remote = await apiRequest<MerchantWebhookDeliveryLogDto[]>(
      `/merchants/webhooks/logs?merchantCode=${encodeURIComponent(code)}&limit=${encodeURIComponent(String(limit))}`,
      {},
      code
    );
    return Array.isArray(remote) ? remote : [];
  },

  async sendTestWebhookPing(merchantCode?: string): Promise<TestWebhookPingResponseDto> {
    const code = resolveMerchantCode(merchantCode);
    return apiRequest<TestWebhookPingResponseDto>(
      '/merchants/webhooks/test',
      {
        method: 'POST',
        body: JSON.stringify({ merchantCode: code }),
      },
      code,
      15000
    );
  },

  async saveWebhookUrl(webhookUrl: string, merchantCode?: string): Promise<boolean> {
    try {
      await this.saveWebhookConfig(webhookUrl, false, merchantCode);
      return true;
    } catch {
      return false;
    }
  },

  async createProduct(
    product: MerchantProductItem,
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    const rawSku = product.sku || 'SKU-001';
    const cleanBaseSku = rawSku.replace(/^MC-\d+-/i, '').replace(/[^a-zA-Z0-9_-]/g, '-');
    const allDistinctImages = Array.from(
      new Set(
        [
          product.imageUrl,
          ...(product.colors || []).map((c) => c.imageUrl),
          ...(product.variantsList || []).map((v: any) => v.imageUrl),
        ].filter((u): u is string => Boolean(u && u.trim()))
      )
    );

    const cleanStatus = product.status === 'DRAFT' ? 'DRAFT' : 'PENDING_APPROVAL';

    const payload = {
      merchantCode: code,
      title: product.title,
      description: product.description || '',
      baseSku: cleanBaseSku || `PROD-${Date.now().toString().slice(-4)}`,
      imageUrl: product.imageUrl || allDistinctImages[0],
      images: allDistinctImages,
      status: cleanStatus,
      variants:
        product.variantsList && product.variantsList.length > 0
          ? product.variantsList.map((v, vIdx) => {
              const matchingColor = (product.colors || []).find(
                (c) =>
                  (c.name || '').trim().toLowerCase() === (v.color || '').trim().toLowerCase()
              );
              const colorImg =
                matchingColor?.imageUrl || (v as any).imageUrl || product.imageUrl || '';
              const rawVarCode = v.variantSku
                ? v.variantSku.replace(new RegExp(`^${product.sku}-?`, 'i'), '').trim()
                : `${v.color || 'STD'}-${v.size || v.attributeValue || 'STD'}`;
              const cleanVarCode = (rawVarCode || `V${vIdx + 1}`)
                .replace(/[^a-zA-Z0-9_-]/g, '-')
                .toUpperCase();

              return {
                title: `${v.color || 'Standard'} / ${v.size || v.attributeValue || 'Standard'}`,
                variantCode: cleanVarCode,
                barcode:
                  (v as any).barcode ||
                  `890${Math.floor(1000000000 + Math.random() * 9000000000)}`,
                price: Number(product.price) || 0,
                defaultBinCode: 'Pending Approval',
                initialStock: Math.max(0, Number(v.stock) || 0),
                imageUrl: colorImg,
                attributes: {
                  color: v.color,
                  size: v.size,
                  hex: matchingColor?.hex || '#111827',
                  attributeName: v.attributeName,
                  attributeValue: v.attributeValue,
                  ...(vIdx === 0
                    ? { allColors: product.colors || [], keyFeatures: product.keyFeatures }
                    : {}),
                  category: product.category,
                  subcategory: product.subcategory,
                  productType: product.productType,
                  status: cleanStatus,
                  approvalStatus: cleanStatus,
                  bin: 'Pending Approval',
                },
              };
            })
          : [
              {
                title: product.variantLabel || 'Standard',
                variantCode: 'STD',
                price: Number(product.price) || 0,
                defaultBinCode: 'Pending Approval',
                initialStock: Math.max(0, Number(product.stock) || 0),
                imageUrl: product.imageUrl,
                attributes: {
                  allColors: product.colors || [],
                  category: product.category,
                  subcategory: product.subcategory,
                  productType: product.productType,
                  keyFeatures: product.keyFeatures,
                  status: cleanStatus,
                  approvalStatus: cleanStatus,
                  bin: 'Pending Approval',
                },
              },
            ],
    };

    try {
      const data = await apiRequest<any>(
        '/inventory/products',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        code,
        15000
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async updateProduct(
    productId: string,
    product: Partial<MerchantProductItem>,
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    const rawSku = product.sku || '';
    const cleanBaseSku = rawSku
      ? rawSku.replace(/^MC-\d+-/i, '').replace(/[^a-zA-Z0-9_-]/g, '-')
      : undefined;
    const activeCurrentImages = Array.from(
      new Set(
        [
          product.imageUrl,
          ...(product.colors || []).map((c) => c.imageUrl),
          ...(product.variantsList || []).map((v: any) => v.imageUrl),
        ].filter((u): u is string => Boolean(u && u.trim()))
      )
    );
    const allDistinctImages =
      activeCurrentImages.length > 0 ? activeCurrentImages : product.images || [];

    const payload: any = {
      merchantCode: code,
      title: product.title,
      description: product.description,
      baseSku: cleanBaseSku,
      imageUrl: product.imageUrl !== undefined ? product.imageUrl : allDistinctImages[0],
      images: product.images !== undefined ? product.images : allDistinctImages,
      ...(product.status ? { status: product.status } : {}),
    };

    if (product.variantsList && product.variantsList.length > 0) {
      const isPendingProd =
        product.status === 'PENDING_APPROVAL' ||
        !product.bin ||
        product.bin === 'Pending Approval' ||
        product.bin === 'Assigned on intake';
      payload.variants = product.variantsList.map((v, vIdx) => {
        const matchingColor = (product.colors || []).find(
          (c) => (c.name || '').trim().toLowerCase() === (v.color || '').trim().toLowerCase()
        );
        const colorImg =
          matchingColor?.imageUrl || (v as any).imageUrl || product.imageUrl || '';
        return {
          id: v.id,
          sku: v.variantSku,
          title: `${v.color || 'Standard'} / ${v.size || 'Standard'}`,
          variantCode: `${(v.color || 'STD').slice(0, 3)}-${(v.size || 'STD').slice(0, 3)}`.toUpperCase(),
          price: Number(product.price) || 0,
          defaultBinCode: isPendingProd ? 'Pending Approval' : product.bin || 'A-01-01',
          initialStock: Math.max(0, Number(v.stock) || 0),
          imageUrl: colorImg,
          attributes: {
            color: v.color,
            size: v.size,
            hex: matchingColor?.hex || '#111827',
            attributeName: v.attributeName,
            attributeValue: v.attributeValue,
            declaredStock: Math.max(0, Number(v.stock) || 0),
            ...(vIdx === 0
              ? { allColors: product.colors || [], keyFeatures: product.keyFeatures }
              : {}),
            category: product.category,
            subcategory: product.subcategory,
            productType: product.productType,
          },
        };
      });
    }

    try {
      const data = await apiRequest<any>(
        `/inventory/products/${encodeURIComponent(productId)}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
        code,
        15000
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async updateProductStatus(
    productId: string,
    status: 'PUBLISHED' | 'STOCK_STORED' | 'APPROVED' | 'DRAFT' | 'PENDING_APPROVAL',
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      const data = await apiRequest<any>(
        `/inventory/products/${encodeURIComponent(productId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
        code
      );
      return { ok: true, data };
    } catch {
      return this.updateProduct(productId, { status }, code);
    }
  },

  async submitProductRevision(
    productId: string,
    proposedSnapshot: ProductRevisionSnapshot,
    reason?: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      const data = await apiRequest<any>(
        `/inventory/products/${encodeURIComponent(productId)}/submit-revision`,
        {
          method: 'POST',
          body: JSON.stringify({ proposedSnapshot, reason }),
        },
        code,
        15000
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async cancelProductRevision(
    productId: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      const data = await apiRequest<any>(
        `/inventory/products/${encodeURIComponent(productId)}/cancel-revision`,
        { method: 'POST' },
        code,
        15000
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async manageProductStock(
    productId: string,
    payload: {
      newVariants?: Array<{
        title?: string;
        color?: string;
        hex?: string;
        size?: string;
        attributeName?: string;
        attributeValue?: string;
        variantCode?: string;
        price?: number;
        wholesalePrice?: number;
        imageUrl?: string;
        stock: number;
      }>;
      adjustments?: Array<{
        variantId?: string;
        variantSku?: string;
        color?: string;
        size?: string;
        newQuantity: number;
        reason?: string;
      }>;
    },
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      const data = await apiRequest<any>(
        `/inventory/products/${encodeURIComponent(productId)}/manage-stock`,
        {
          method: 'POST',
          body: JSON.stringify({
            merchantCode: code,
            ...payload,
          }),
        },
        code,
        15000
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async submitStockManageRequest(
    productId: string,
    payload: {
      operationType?: 'ADJUST' | 'RESTOCK' | 'RETURN';
      scope?: 'VARIANT' | 'ALL_VARIANTS';
      requestedQty?: number;
      variantId?: string;
      variantSku?: string;
      color?: string;
      size?: string;
      destination?: string;
      carrier?: string;
      trackingRef?: string;
      note?: string;
      newVariants?: Array<any>;
      adjustments?: Array<any>;
      reason?: string;
    },
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      const data = await apiRequest<any>(
        `/inventory/products/${encodeURIComponent(productId)}/stock-manage-requests`,
        {
          method: 'POST',
          body: JSON.stringify({
            merchantCode: code,
            ...payload,
          }),
        },
        code,
        15000
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async getStockManageRequests(merchantIdentifier?: string): Promise<any[]> {
    const code = resolveMerchantCode(merchantIdentifier);
    const query = code ? `?merchantCode=${encodeURIComponent(code)}` : '';
    const remote = await apiRequest<any[]>(`/inventory/stock-manage-requests${query}`, {}, code);
    return Array.isArray(remote) ? remote : [];
  },

  async cancelStockManageRequest(
    requestId: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      await apiRequest<any>(
        `/inventory/stock-manage-requests/${encodeURIComponent(requestId)}`,
        { method: 'DELETE' },
        code,
        10000
      );
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async deleteProduct(
    productId: string,
    merchantCode?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    try {
      await apiRequest<any>(
        `/inventory/products/${encodeURIComponent(productId)}`,
        { method: 'DELETE' },
        code
      );
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },

  async createOrder(
    order: MerchantOrderItem & { idempotencyKey?: string },
    merchantCode?: string
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    const code = resolveMerchantCode(merchantCode);
    const idempotencyKey =
      order.idempotencyKey || `${code}:${order.orderNumber || order.id}`;

    const payload = {
      merchantCode: code,
      idempotencyKey,
      externalOrderId: order.orderNumber || order.id,
      customerName: order.customer,
      customerPhone: order.phone,
      customerAddress: order.address,
      city: order.city || 'Dhaka',
      notes: order.notes?.trim() || undefined,
      personalNote: order.personalNote?.trim() || undefined,
      courierNote: order.courierNote?.trim() || undefined,
      memoCode: order.memoCode || 'MEMO-DEFAULT',
      courierProvider: order.courier || undefined,
      totalAmount: Number(order.amount) || Number(order.codAmount) || 0,
      codAmount: isNaN(Number(order.codAmount))
        ? Number(order.amount) || 0
        : Number(order.codAmount),
      subtotal: isNaN(Number(order.subtotal))
        ? Number(order.amount) || 0
        : Number(order.subtotal),
      deliveryFee: isNaN(Number(order.deliveryFee)) ? 0 : Number(order.deliveryFee),
      discount: isNaN(Number(order.discount)) ? 0 : Number(order.discount),
      advancePayment: isNaN(Number(order.advancePayment)) ? 0 : Number(order.advancePayment),
      paymentMethod: order.paymentMethod,
      paymentStatus:
        order.paymentStatus || (Number(order.codAmount) === 0 ? 'Paid' : 'Unpaid'),
      advancePaymentMethod: order.advancePaymentMethod,
      advanceTrxId: order.advanceTrxId,
      timeline: order.timeline,
      allowBackorder: false,
      items:
        order.lineItems && order.lineItems.length > 0
          ? order.lineItems.map((li) => ({
              variantId: li.variantId || (li.id !== li.productId ? li.id : undefined),
              productId: li.productId || order.productId || li.id,
              sku: li.sku,
              title: li.title,
              productTitle: li.title,
              variantLabel: li.variant,
              color: li.color,
              size: li.size,
              quantity: li.quantity || 1,
              unitPrice: Number(li.price) || 0,
            }))
          : [
              {
                variantId: undefined,
                productId: order.productId,
                sku: '',
                title: order.items || 'Product',
                productTitle: order.items || 'Product',
                variantLabel: 'Standard',
                quantity: order.qty || 1,
                unitPrice: Math.round(
                  (Number(order.amount) || 0) / Math.max(1, order.qty || 1)
                ),
              },
            ],
    };

    try {
      const data = await apiRequest<any>(
        '/orders',
        {
          method: 'POST',
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(payload),
        },
        code,
        15000
      );
      return { ok: true, data };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network request failed' };
    }
  },
};
