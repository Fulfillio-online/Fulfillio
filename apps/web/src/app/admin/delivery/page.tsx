'use client';

import React from 'react';
import { WarehouseDeliveryTracker } from '@/features/admin/delivery';

export default function AdminDeliveryPage() {
  return (
    <div className="space-y-6">
      <WarehouseDeliveryTracker />
    </div>
  );
}
