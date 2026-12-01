'use client';

import React, { use } from 'react';
import { OrderDetailsView } from '@/features/admin/orders/components/OrderDetailsView';

export default function WmsOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <OrderDetailsView orderId={id} portalMode="worker" />;
}
