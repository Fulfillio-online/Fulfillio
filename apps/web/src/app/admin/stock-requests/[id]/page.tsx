'use client';

import React, { use } from 'react';
import { StockManageRequestDetailPage } from '@/features/admin/products/components/StockManageRequestDetailPage';

interface AdminStockRequestDetailRouteProps {
  params: Promise<{ id: string }>;
}

export default function AdminStockRequestDetailRoute({
  params,
}: AdminStockRequestDetailRouteProps) {
  const { id } = use(params);
  return <StockManageRequestDetailPage requestId={decodeURIComponent(id)} />;
}
