export interface IsolatedPrintOptions {
  rootId?: string;
  maxMountWaitMs?: number;
  maxImageWaitMs?: number;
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
