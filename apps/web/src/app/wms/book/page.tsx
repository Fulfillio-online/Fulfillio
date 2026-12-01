'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function WmsBookRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/wms/handover');
  }, [router]);

  return (
    <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm animate-pulse">
      Redirecting to Courier Book &amp; Handover...
    </div>
  );
}
