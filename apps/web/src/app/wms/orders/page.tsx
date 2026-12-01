'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  OrdersPipelineManager,
  PipelineMainTab,
  WorkerPipelineScope,
} from '@/features/admin/orders';
import { getActiveWorkerSession, ActiveWorkerSession } from '@/lib/warehouseSync';

function WorkerOrdersPipelineContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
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

  const rawTab = searchParams.get('tab');
  const rawScope = searchParams.get('scope');
  const searchQuery =
    searchParams.get('search') || searchParams.get('q') || searchParams.get('sku') || '';

  const activeTab: PipelineMainTab =
    rawTab === 'pack' || rawTab === 'dispatch' ? rawTab : 'pick';

  const initialWorkerScope: WorkerPipelineScope =
    rawScope === 'my'
      ? 'MY_ASSIGNED'
      : rawScope === 'unassigned'
      ? 'UNASSIGNED'
      : rawScope === 'handled'
      ? 'HANDLED_BY_ME'
      : 'ALL_ACTIVE';

  const handleTabChange = (newTab: PipelineMainTab) => {
    const qs = new URLSearchParams();
    qs.set('tab', newTab);
    if (rawScope) qs.set('scope', rawScope);
    if (searchQuery) qs.set('search', searchQuery);
    router.replace(`/wms/orders?${qs.toString()}`, { scroll: false });
  };

  return (
    <OrdersPipelineManager
      portalMode="worker"
      activeTab={activeTab}
      initialSearch={searchQuery}
      initialWorkerScope={initialWorkerScope}
      currentWorker={workerSession}
      onTabChange={handleTabChange}
    />
  );
}

export default function WmsOrdersPipelinePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-600 dark:text-slate-300 tabular-nums text-sm animate-pulse">
          Loading Worker Order Pipeline...
        </div>
      }
    >
      <WorkerOrdersPipelineContent />
    </Suspense>
  );
}
