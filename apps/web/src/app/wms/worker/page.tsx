'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function WorkerRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/wms/orders');
  }, [router]);

  return (
    <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400 font-mono">
      Redirecting to Fulfillio Worker Order Pipeline...
    </div>
  );
}
