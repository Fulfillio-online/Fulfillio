'use client';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function WmsOrdersRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const rawTab = searchParams.get('tab');
    const qs = new URLSearchParams();
    const scope = searchParams.get('scope');
    const search = searchParams.get('search') || searchParams.get('q') || searchParams.get('sku');
    if (scope) qs.set('scope', scope);
    if (search) qs.set('search', search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';

    if (rawTab === 'pack') {
      router.replace(`/wms/pack${suffix}`);
    } else if (rawTab === 'dispatch') {
      router.replace(`/wms/handover${suffix}`);
    } else {
      router.replace(`/wms/pick${suffix}`);
    }
  }, [router, searchParams]);

  return (
    <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm animate-pulse">
      Redirecting to Staff Fulfillment...
    </div>
  );
}

export default function WmsOrdersPipelinePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm animate-pulse">
          Loading...
        </div>
      }
    >
      <WmsOrdersRedirect />
    </Suspense>
  );
}
