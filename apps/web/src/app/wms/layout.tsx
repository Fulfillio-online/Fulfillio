'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  WmsProvider,
  WmsHeader,
  WmsPipelineNav,
  WmsMobileBottomNav,
  ThermalMemoModal,
  useWms,
} from '@/features/wms';
import {
  ensurePortalSessionFresh,
  isAdminLoggedIn,
  isWorkerLoggedIn,
  purgeStalePortalCachesIfNeeded,
} from '@/lib/warehouseSync';
import { CheckCircle2 } from 'lucide-react';

function WmsLayoutInner({ children }: { children: React.ReactNode }) {
  const { toastMessage, activePrintOrder, setActivePrintOrder } = useWms();

  return (
    <div className="flex flex-col min-h-screen bg-slate-50/80 dark:bg-navy-950 text-navy-900 dark:text-slate-100 selection:bg-orange-500 selection:text-white font-sans antialiased transition-colors">
      {/* Compact Sticky Top Header */}
      <WmsHeader />

      {/* Desktop / Tablet Pipeline Navigation Bar */}
      <WmsPipelineNav />

      {/* Toast Notification (Positioned above mobile bottom nav) */}
      {toastMessage && (
        <div className="fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto sm:right-6 z-50 animate-in slide-in-from-bottom-3 duration-200">
          <div className="px-4 py-3 rounded-2xl bg-navy-900 dark:bg-emerald-600 text-white font-semibold text-xs shadow-2xl flex items-center gap-2.5 border border-white/10">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 dark:text-white" />
            <span className="leading-snug">{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Dynamic 4x6 Thermal Memo Print Modal */}
      {activePrintOrder && (
        <ThermalMemoModal
          order={activePrintOrder}
          onClose={() => setActivePrintOrder(null)}
        />
      )}

      {/* Main Content Area (Extra bottom padding on mobile for bottom nav) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 py-4 sm:px-6 sm:py-6 pb-24 md:pb-8">
        {children}
      </main>

      {/* Mobile Native-App Bottom Navigation Bar */}
      <WmsMobileBottomNav />
    </div>
  );
}

export default function WmsRootLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const isLoginRoute = pathname === '/wms/login' || Boolean(pathname?.startsWith('/wms/login'));

  useEffect(() => {
    purgeStalePortalCachesIfNeeded();
    if (isLoginRoute) {
      setAuthChecked(true);
      return;
    }
    let cancelled = false;
    const verifySession = async () => {
      if (typeof window === 'undefined') return;
      const workerOk = isWorkerLoggedIn() ? await ensurePortalSessionFresh('worker') : false;
      const adminOk = !workerOk && isAdminLoggedIn() ? await ensurePortalSessionFresh('admin') : false;
      if (cancelled) return;
      if (!workerOk && !adminOk) {
        router.replace('/login?role=staff');
        return;
      }
      setAuthChecked(true);
    };
    void verifySession();
    return () => {
      cancelled = true;
    };
  }, [isLoginRoute, router]);

  if (isLoginRoute) {
    return <>{children}</>;
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-navy-950 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-3">
        <div className="h-6 w-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-medium">Verifying warehouse staff session...</span>
      </div>
    );
  }

  return (
    <WmsProvider>
      <WmsLayoutInner>{children}</WmsLayoutInner>
    </WmsProvider>
  );
}
