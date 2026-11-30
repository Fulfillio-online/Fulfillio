'use client';

import React, { Suspense } from 'react';
import { AdminBillingManager } from '@/features/admin/billing';

export default function AdminBillingPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-10 w-72 rounded-xl bg-slate-200/70 dark:bg-navy-900/70" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 rounded-2xl bg-slate-200/70 dark:bg-navy-900/70" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-slate-200/70 dark:bg-navy-900/70" />
        </div>
      }
    >
      <AdminBillingManager />
    </Suspense>
  );
}
