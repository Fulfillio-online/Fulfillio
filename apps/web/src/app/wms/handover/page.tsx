'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  OrdersPipelineManager,
  WorkerPipelineScope,
} from '@/features/admin/orders';
import { getActiveWorkerSession, ActiveWorkerSession } from '@/lib/warehouseSync';

function WmsHandoverContent() {
  const searchParams = useSearchParams();
  const [workerSession, setWorkerSession] = useState<ActiveWorkerSession | null>(null);

  useEffect(() => {
    setWorkerSession(getActiveWorkerSession());
    const onSync = () => setWorkerSession(getActiveWorkerSession());
    window.addEventListener('fulfillio-warehouse-sync', onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener('fulfillio-warehouse-sync', onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const rawScope = searchParams.get('scope');
  const searchQuery =
    searchParams.get('search') || searchParams.get('q') || searchParams.get('sku') || '';

  const initialWorkerScope: WorkerPipelineScope =
    rawScope === 'my_bins'
      ? 'MY_BINS'
      : rawScope === 'my'
      ? 'MY_ASSIGNED'
      : rawScope === 'unassigned'
      ? 'UNASSIGNED'
      : rawScope === 'handled'
      ? 'HANDLED_BY_ME'
      : 'ALL_ACTIVE';

  return (
    <OrdersPipelineManager
      portalMode="worker"
      lockedStage="dispatch"
      initialSearch={searchQuery}
      initialWorkerScope={initialWorkerScope}
      currentWorker={workerSession}
    />
  );
}

export default function WmsHandoverPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm animate-pulse">
          Loading Handover &amp; Courier Dispatch...
        </div>
      }
    >
      <WmsHandoverContent />
    </Suspense>
  );
}
