'use client';

import React, { Suspense } from 'react';
import { PaymentRequestsManager } from '@/features/admin/payouts';

export default function AdminPayoutsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-10 w-64 rounded-xl bg-slate-200/70 dark:bg-navy-900/70" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 rounded-2xl bg-slate-200/70 dark:bg-navy-900/70" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-slate-200/70 dark:bg-navy-900/70" />
        </div>
      }
    >
      <PaymentRequestsManager />
    </Suspense>
  );
}
