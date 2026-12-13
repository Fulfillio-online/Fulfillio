'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { AdminHeader } from '@/components/admin/AdminHeader';
import {
  ensurePortalSessionFresh,
  isAdminLoggedIn,
  purgeStalePortalCachesIfNeeded,
} from '@/lib/warehouseSync';

interface AdminLayoutProps {
  children: React.ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === '/admin/login' || Boolean(pathname?.startsWith('/admin/login'));

  useEffect(() => {
    purgeStalePortalCachesIfNeeded();
    if (isLoginRoute) {
      setAuthChecked(true);
      return;
    }
    let cancelled = false;
    const verifySession = async () => {
      if (typeof window === 'undefined') return;
      if (!isAdminLoggedIn()) {
        router.replace('/admin/login');
        return;
      }
      const fresh = await ensurePortalSessionFresh('admin');
      if (cancelled) return;
      if (!fresh) {
        router.replace('/admin/login?expired=1');
        return;
      }
      setAuthChecked(true);
    };
    void verifySession();
    return () => {
      cancelled = true;
    };
  }, [isLoginRoute, router]);

  // If on admin login page, render full-bleed standalone layout without admin sidebar/header
  if (isLoginRoute) {
    return <>{children}</>;
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-navy-950 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-3">
        <div className="h-6 w-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-medium">Verifying admin session...</span>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-navy-950 text-navy-900 dark:text-white">
      {/* Mobile / Tablet Backdrop Overlay */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-navy-950/80 backdrop-blur-sm lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Modular Sidebar Navigation: 100% Fixed height, independently scrollable */}
      <AdminSidebar
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main Content Area: Independently scrollable, stays beside fixed sidebar */}
      <main className="flex-1 h-full min-w-0 flex flex-col overflow-y-auto overflow-x-hidden">
        {/* Modular Top Header */}
        <AdminHeader onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)} />

        {/* Dynamic Page Content */}
        <div className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1">
          {children}
        </div>
      </main>
    </div>
  );
}
