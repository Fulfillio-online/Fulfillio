'use client';

import React, { useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMerchant } from '@/features/merchant/portal/MerchantContext';
import { MerchantOrderDetailsTab } from '@/features/merchant/portal/components/tabs/MerchantOrderDetailsTab';
import { MerchantOrderItem } from '@/features/merchant/portal/types';
import { ArrowLeft, PackageX } from 'lucide-react';

export default function MerchantOrderDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const { orders, isLoadingOrders, updateOrderStatus, cancelOrder, showToast } = useMerchant();

  const rawParamId = typeof params?.id === 'string' ? params.id : '';

  const targetOrder = useMemo<MerchantOrderItem | null>(() => {
    if (!rawParamId) return null;
    const decodedId = decodeURIComponent(rawParamId).trim();
    const cleanId = decodedId.replace(/^#/, '').toLowerCase().trim();

    return (
      orders.find((o) => {
        const oId = (o.id || '').replace(/^#/, '').toLowerCase().trim();
        const oNum = (o.orderNumber || '').replace(/^#/, '').toLowerCase().trim();
        return oId === cleanId || oNum === cleanId;
      }) || null
    );
  }, [orders, rawParamId]);

  if (isLoadingOrders && !targetOrder) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-3">
        <div className="h-6 w-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-slate-500 dark:text-slate-400">Loading order details...</p>
      </div>
    );
  }

  if (!targetOrder) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
        <div className="h-16 w-16 bg-slate-100 dark:bg-navy-800 rounded-full flex items-center justify-center mx-auto text-slate-500">
          <PackageX className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Order Not Found</h2>
        <p className="text-sm text-slate-400">
          We could not find an order matching{' '}
          <span className="font-mono text-emerald-400 font-semibold">
            #{rawParamId.replace(/^#/, '')}
          </span>
          .
        </p>
        <div>
          <button
            onClick={() => router.push('/merchant/orders')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-900 dark:text-slate-200 rounded-lg text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Orders List</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <MerchantOrderDetailsTab
      order={targetOrder}
      onUpdateStatus={updateOrderStatus}
      onCancelOrder={cancelOrder}
      onTriggerToast={showToast}
    />
  );
}
