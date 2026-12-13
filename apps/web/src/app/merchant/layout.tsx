'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { MerchantProvider, useMerchant } from '@/features/merchant/portal/MerchantContext';
import { MerchantSidebar } from '@/features/merchant/portal/components/MerchantSidebar';
import { MerchantHeader } from '@/features/merchant/portal/components/MerchantHeader';
import {
  ensurePortalSessionFresh,
  isMerchantLoggedIn,
  purgeStalePortalCachesIfNeeded,
} from '@/lib/warehouseSync';

function MerchantLayoutInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const {
    profile,
    toastMessage,
    clearToast,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen,
    ordersError,
    productsError,
    memosError,
    profileError,
    refetchAll,
  } = useMerchant();

  const activeError = profileError || productsError || ordersError || memosError;

  useEffect(() => {
    let cancelled = false;
    const verifySession = async () => {
      if (typeof window === 'undefined') return;
      purgeStalePortalCachesIfNeeded();
      if (!isMerchantLoggedIn()) {
        router.replace('/login?role=merchant');
        return;
      }
      const fresh = await ensurePortalSessionFresh('merchant');
      if (cancelled) return;
      if (!fresh) {
        router.replace('/login?role=merchant&expired=1');
        return;
      }
      setAuthChecked(true);
    };
    void verifySession();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 gap-3">
        <div className="h-6 w-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-medium">Checking login session...</span>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-navy-950 text-navy-900 dark:text-white w-full overflow-x-hidden transition-colors duration-200">
      <MerchantSidebar
        profile={profile}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen w-full min-w-0 overflow-x-hidden">
        <MerchantHeader
          profile={profile}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
        />

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto min-w-0">
          {activeError && (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-500/40 text-rose-950 dark:text-rose-100 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0" />
                <span className="leading-snug truncate sm:whitespace-normal">
                  Failed to sync latest data from server: {activeError}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void refetchAll()}
                className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 hover:text-rose-950 dark:hover:text-white text-xs font-bold px-3 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-900/60 hover:bg-rose-200 dark:hover:bg-rose-800 transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {toastMessage && (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/90 border border-emerald-300 dark:border-emerald-500/40 text-emerald-950 dark:text-emerald-100 text-xs sm:text-sm font-semibold flex items-center justify-between shadow-md shadow-emerald-950/5 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="leading-snug truncate sm:whitespace-normal">{toastMessage}</span>
              </div>
              <button
                onClick={clearToast}
                className="text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-white ml-3 text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-100/80 dark:bg-emerald-900/50 hover:bg-emerald-200 dark:hover:bg-emerald-800 transition-colors cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}

export default function MerchantLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginRoute =
    pathname === '/merchant/login' || Boolean(pathname?.startsWith('/merchant/login'));

  useEffect(() => {
    purgeStalePortalCachesIfNeeded();
  }, []);

  if (isLoginRoute) {
    return <>{children}</>;
  }

  return (
    <MerchantProvider>
      <MerchantLayoutInner>{children}</MerchantLayoutInner>
    </MerchantProvider>
  );
}
