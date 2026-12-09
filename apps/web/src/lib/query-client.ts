import { QueryClient } from '@tanstack/react-query';

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000, // 30 seconds
        gcTime: 5 * 60 * 1000, // 5 minutes
        refetchOnWindowFocus: true,
        retry: 1,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined = undefined;

export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') {
    return makeQueryClient();
  }
  if (!browserQueryClient) {
    browserQueryClient = makeQueryClient();
  }
  return browserQueryClient;
}

function normalizeMerchantCode(merchantCode?: string | null): string {
  return (merchantCode || '').trim().toUpperCase();
}

export const merchantQueryKeys = {
  all: ['merchant'] as const,
  scope: (merchantCode: string) => ['merchant', normalizeMerchantCode(merchantCode)] as const,
  profile: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'profile'] as const,
  products: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'products'] as const,
  orders: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'orders'] as const,
  memos: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'memos'] as const,
  asns: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'asns'] as const,
  stockManageRequests: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'stock-manage-requests'] as const,
  apiKeys: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'api-keys'] as const,
  webhookConfig: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'webhook-config'] as const,
  webhookLogs: (merchantCode: string) =>
    ['merchant', normalizeMerchantCode(merchantCode), 'webhook-logs'] as const,
};

/**
 * Immediately clears cached merchant server state from TanStack Query.
 * Called on logout and merchant session switches to prevent cross-tenant cache leaks.
 */
export function clearMerchantQueryCache(merchantCode?: string): void {
  if (typeof window === 'undefined') return;
  const queryClient = getQueryClient();
  if (merchantCode) {
    queryClient.removeQueries({ queryKey: merchantQueryKeys.scope(merchantCode) });
    queryClient.removeQueries({ queryKey: ['merchantEarnings', merchantCode] });
  } else {
    queryClient.removeQueries({ queryKey: merchantQueryKeys.all });
    queryClient.removeQueries({ queryKey: ['merchantEarnings'] });
    queryClient.removeQueries({ queryKey: ['payoutRequests'] });
    queryClient.removeQueries({ queryKey: ['settlements'] });
    queryClient.removeQueries({ queryKey: ['billingOverview'] });
  }
}

/**
 * Clears all authenticated portal query caches (merchant + admin + billing + returns).
 * Called on logout or role/session switch to prevent cross-tenant/cross-user stale reads.
 */
export function clearAllPortalQueryCaches(): void {
  if (typeof window === 'undefined') return;
  const queryClient = getQueryClient();
  queryClient.removeQueries({ queryKey: merchantQueryKeys.all });
  queryClient.removeQueries({ queryKey: ['merchantEarnings'] });
  queryClient.removeQueries({ queryKey: ['payoutRequests'] });
  queryClient.removeQueries({ queryKey: ['settlements'] });
  queryClient.removeQueries({ queryKey: ['billingOverview'] });
  queryClient.removeQueries({ queryKey: ['adminOrderEarnings'] });
  queryClient.removeQueries({ queryKey: ['adminFinanceAnalytics'] });
  queryClient.removeQueries({ queryKey: ['adminOperationsDashboard'] });
  queryClient.removeQueries({ queryKey: ['returns'] });
  queryClient.removeQueries({ queryKey: ['returnStats'] });
}
