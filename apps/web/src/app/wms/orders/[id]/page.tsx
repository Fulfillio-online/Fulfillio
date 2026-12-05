'use client';

import React, { Suspense, use } from 'react';
import { OrderDetailsView } from '@/features/admin/orders/components/OrderDetailsView';

export default function WmsOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <Suspense
      fallback={
        <div className="py-16 text-center text-xs text-slate-400">
          Loading order details...
        </div>
      }
    >
      <OrderDetailsView orderId={id} portalMode="worker" />
    </Suspense>
  );
}
