export type MemoPrintFormat = 'THERMAL_4X6' | 'POS_80MM';

export const MEMO_PRINT_FORMAT_STORAGE_KEY = 'fulfillio_memo_print_format_v1';

const DYNAMIC_PAGE_SIZE_STYLE_ID = 'fulfillio-dynamic-page-size';

export function getSavedMemoPrintFormat(): MemoPrintFormat {
  if (typeof window === 'undefined') return 'THERMAL_4X6';
  try {
    const stored = window.localStorage.getItem(MEMO_PRINT_FORMAT_STORAGE_KEY);
    return stored === 'POS_80MM' ? 'POS_80MM' : 'THERMAL_4X6';
  } catch {
    return 'THERMAL_4X6';
  }
}

export function saveMemoPrintFormat(format: MemoPrintFormat): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEMO_PRINT_FORMAT_STORAGE_KEY, format);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export interface IsolatedPrintOptions {
  rootId?: string;
  maxMountWaitMs?: number;
  maxImageWaitMs?: number;
  memoFormat?: MemoPrintFormat;
}

/**
 * Waits until the isolated print portal (#fulfillio-print-invoice-root) is mounted,
 * its child elements and images have finished painting, applies print isolation classes
 * on both <html> and <body>, triggers window.print(), and cleans up after `afterprint`
 * (or a safe fallback delay) so the portal is never unmounted before the browser snapshots it.
 */
export function runIsolatedInvoicePrint(
  onCleanup: () => void,
  options?: IsolatedPrintOptions,
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const rootId = options?.rootId || 'fulfillio-print-invoice-root';
  const maxMountWaitMs = options?.maxMountWaitMs ?? 800;
  const maxImageWaitMs = options?.maxImageWaitMs ?? 1500;

  let cancelled = false;
  let cleanedUp = false;
  let rafId = 0;
  let fallbackTimer: number | null = null;
  let imgTimeoutTimer: number | null = null;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    window.removeEventListener('afterprint', cleanup);
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (imgTimeoutTimer !== null) {
      window.clearTimeout(imgTimeoutTimer);
      imgTimeoutTimer = null;
    }
    document.documentElement.classList.remove('printing-single-invoice');
    document.body.classList.remove('printing-single-invoice');
    if (options?.memoFormat) {
      document.getElementById(DYNAMIC_PAGE_SIZE_STYLE_ID)?.remove();
    }
    if (!cancelled) {
      onCleanup();
    }
  };

  const cancel = () => {
    cancelled = true;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    cleanup();
  };

  const waitForImages = (root: HTMLElement): Promise<void> => {
    const imgs = Array.from(root.querySelectorAll('img')).filter(
      (img) => Boolean(img.getAttribute('src')) && !img.complete,
    );
    if (imgs.length === 0) return Promise.resolve();

    return new Promise((resolve) => {
      let remaining = imgs.length;
      let settled = false;
      const doneOne = () => {
        if (settled) return;
        remaining -= 1;
        if (remaining <= 0) {
          settled = true;
          if (imgTimeoutTimer !== null) {
            window.clearTimeout(imgTimeoutTimer);
            imgTimeoutTimer = null;
          }
          resolve();
        }
      };

      imgs.forEach((img) => {
        img.addEventListener('load', doneOne, { once: true });
        img.addEventListener('error', doneOne, { once: true });
      });

      imgTimeoutTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, maxImageWaitMs);
    });
  };

  const commitPrint = () => {
    if (cancelled) return;
    if (options?.memoFormat) {
      let styleEl = document.getElementById(DYNAMIC_PAGE_SIZE_STYLE_ID) as HTMLStyleElement | null;
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = DYNAMIC_PAGE_SIZE_STYLE_ID;
        document.head.appendChild(styleEl);
      }
      const pageSize = options.memoFormat === 'POS_80MM' ? '80mm auto' : '4in 6in';
      styleEl.textContent = `@media print { @page { size: ${pageSize}; margin: 0mm; } }`;
    }
    document.documentElement.classList.add('printing-single-invoice');
    document.body.classList.add('printing-single-invoice');

    // Wait 2 animation frames so CSS isolation and layout are fully painted before printing
    window.requestAnimationFrame(() => {
      if (cancelled) return;
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        window.addEventListener('afterprint', cleanup, { once: true });
        try {
          window.print();
        } catch {
          cleanup();
          return;
        }
        // Fallback cleanup for browsers/environments where afterprint does not fire reliably
        fallbackTimer = window.setTimeout(cleanup, 1500);
      });
    });
  };

  const startTime = performance.now();
  const waitForMountAndPaint = () => {
    if (cancelled) return;
    const root = document.getElementById(rootId);
    if (root && root.childElementCount > 0) {
      void waitForImages(root).then(() => {
        if (!cancelled) commitPrint();
      });
      return;
    }
    if (performance.now() - startTime >= maxMountWaitMs) {
      if (root) {
        commitPrint();
      } else {
        cleanup();
      }
      return;
    }
    rafId = window.requestAnimationFrame(waitForMountAndPaint);
  };

  rafId = window.requestAnimationFrame(waitForMountAndPaint);
  return cancel;
}
