import { Job } from 'bullmq';
import * as fs from 'fs';
import * as path from 'path';
import { getPrismaClient } from '../db/prisma.client';
import { workerConfig } from '../config/worker.config';
import { compileInvoiceHtml, InvoiceTemplateData } from '../templates/invoice.html';
import { MemoPaperSize, MemoTemplateLayout } from '@fulfillio/contracts';

export interface PdfJobData {
  orderId: string;
  memoCode?: string;
}

// Shared Chromium browser manager to avoid launching a new browser per PDF job
let sharedBrowser: any = null;
let browserLaunchPromise: Promise<any> | null = null;
let activePages = 0;
let jobsProcessedWithCurrentBrowser = 0;
let idleTimer: NodeJS.Timeout | null = null;

function clearIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

export async function closeSharedBrowser() {
  clearIdleTimer();
  const browserToClose = sharedBrowser;
  sharedBrowser = null;
  jobsProcessedWithCurrentBrowser = 0;
  if (browserToClose) {
    try {
      await browserToClose.close();
      console.log('[Worker - PDF] Shared Chromium browser closed cleanly.');
    } catch (err: any) {
      console.warn(`[Worker - PDF] Error closing shared browser: ${err?.message}`);
    }
  }
}

function scheduleIdleClose() {
  clearIdleTimer();
  idleTimer = setTimeout(() => {
    if (activePages === 0 && sharedBrowser) {
      console.log('[Worker - PDF] Browser idle timeout reached. Closing Chromium to free RAM.');
      void closeSharedBrowser();
    }
  }, workerConfig.pdf.idleTimeoutMs);
  if (typeof idleTimer.unref === 'function') {
    idleTimer.unref();
  }
}

async function getSharedBrowser(puppeteer: any) {
  clearIdleTimer();

  if (sharedBrowser && sharedBrowser.isConnected()) {
    return sharedBrowser;
  }

  if (browserLaunchPromise) {
    return browserLaunchPromise;
  }

  browserLaunchPromise = (async () => {
    const launchOptions: any = {
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-extensions',
      ],
    };

    if (process.env.PUPPETEER_EXECUTABLE_PATH) {
      launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
    }

    const browser = await puppeteer.launch(launchOptions);
    browser.on('disconnected', () => {
      if (sharedBrowser === browser) {
        sharedBrowser = null;
        jobsProcessedWithCurrentBrowser = 0;
      }
    });

    sharedBrowser = browser;
    jobsProcessedWithCurrentBrowser = 0;
    console.log('[Worker - PDF] Launched shared Chromium browser instance.');
    return browser;
  })();

  try {
    return await browserLaunchPromise;
  } finally {
    browserLaunchPromise = null;
  }
}

export async function processPdfJob(job: Job<PdfJobData>) {
  const { orderId, memoCode } = job.data;
  console.log(`[Worker - PDF] Processing invoice render for Order ID: ${orderId} (Memo: ${memoCode || 'default'})`);

  const prisma = getPrismaClient();

  // 1. Fetch Order with Items and Merchant (explicit safe select on merchant — no PII/secrets)
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      merchant: {
        select: {
          id: true,
          merchantCode: true,
          businessName: true,
          phone: true,
          location: true,
        },
      },
      items: {
        include: {
          variant: {
            include: {
              product: {
                select: {
                  id: true,
                  title: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!order) {
    throw new Error(`Order ${orderId} not found in database.`);
  }

  // 2. Resolve Memo Template (with fallback to merchant's default template)
  let templateLayout: MemoTemplateLayout | null = null;
  const targetMemoCode = memoCode || order.memoCode || 'MEMO-DEFAULT';

  let memoRecord = await prisma.memoTemplate.findFirst({
    where: {
      merchantId: order.merchantId,
      memoCode: targetMemoCode,
    },
  });

  if (!memoRecord) {
    memoRecord = await prisma.memoTemplate.findFirst({
      where: {
        merchantId: order.merchantId,
        isDefault: true,
      },
    });
  }

  if (memoRecord && memoRecord.layout) {
    templateLayout = memoRecord.layout as unknown as MemoTemplateLayout;
  } else {
    // Fallback default
    templateLayout = {
      header: {
        showLogo: false,
        storeName: order.merchant.businessName,
        phone: order.merchant.phone || undefined,
        address: order.merchant.location || undefined,
        brandColor: '#1e3a8a',
      },
      fields: {
        showBarcode: true,
        showCourierSlip: true,
        showCustomerNotes: true,
        showSKU: true,
        showUnitPrice: true,
        showTaxTotal: false,
      },
      footer: {
        thankYouMessage: 'Thank you for your business!',
        terms: 'Return accepted within 7 days with original packaging.',
      },
      paperSize: MemoPaperSize.A4,
    };
  }

  // 3. Compile Template Data
  const templateData: InvoiceTemplateData = {
    orderId: order.id,
    memoCode: targetMemoCode,
    template: templateLayout,
    merchant: {
      name: order.merchant.businessName,
      phone: order.merchant.phone || undefined,
      address: order.merchant.location || undefined,
    },
    customer: {
      name: order.customerName,
      phone: order.customerPhone,
      address: order.customerAddress,
      city: order.city || undefined,
    },
    items: (order.items || []).map((item: any) => ({
      productTitle: item.productTitle || item.variant?.product?.title || item.variant?.title || 'Order Item',
      sku: item.sku || item.variant?.sku || 'SKU-N/A',
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      total: Number(item.unitPrice) * item.quantity,
    })),
    financials: {
      subtotal: Number(order.subtotal ?? order.totalAmount),
      deliveryFee: Number(order.deliveryFee ?? 0),
      discount: Number(order.discount ?? 0),
      advancePayment: Number(order.advancePayment ?? 0),
      totalAmount: Number(order.totalAmount),
      codAmount: Number(order.codAmount),
      packagingCost: Number(order.packagingCost),
    },
    courier: {
      provider: order.courierProvider || undefined,
      trackingCode: order.trackingCode || undefined,
      consignmentId: order.consignmentId || undefined,
    },
    courierNote: order.courierNote?.trim() || undefined,
    compiledAt: new Date().toISOString(),
  };

  const htmlContent = compileInvoiceHtml(templateData);

  // 4. Output Directory & Path Containment
  const outDir = path.resolve(process.cwd(), workerConfig.storage.invoicesDir);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const safeOrderId = String(order.id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!safeOrderId) {
    throw new Error('Invalid order ID for invoice output path.');
  }

  const resolveContainedPath = (fileName: string): string => {
    const resolvedOutDir = path.resolve(outDir);
    const resolvedTarget = path.resolve(resolvedOutDir, fileName);
    const relative = path.relative(resolvedOutDir, resolvedTarget);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`Resolved invoice path escapes output directory: ${fileName}`);
    }
    return resolvedTarget;
  };

  let outputFileName = `invoice-${safeOrderId}.pdf`;
  let outputFilePath = resolveContainedPath(outputFileName);
  let renderEngine = 'puppeteer';

  // 5. Render via Puppeteer (hardened: JS disabled + all external network requests blocked to prevent SSRF)
  try {
    let puppeteer: any = null;
    try {
      const mod: any = await import('puppeteer');
      puppeteer = mod?.default ?? mod;
    } catch {
      puppeteer = null;
    }

    if (!puppeteer) {
      throw new Error('Puppeteer package not installed or binary missing');
    }

    const browser = await getSharedBrowser(puppeteer);
    let page: any = null;
    activePages += 1;

    try {
      page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on('request', (req: any) => {
        const url = String(req.url() || '');
        if (url === 'about:blank' || url.startsWith('data:')) {
          void req.continue().catch(() => {});
        } else {
          void req.abort('blockedbyclient').catch(() => {});
        }
      });

      await page.setContent(htmlContent, { waitUntil: 'domcontentloaded', timeout: 15_000 });

      const isPos80 = templateLayout.paperSize === MemoPaperSize.POS_80MM;
      const isThermal = templateLayout.paperSize === MemoPaperSize.THERMAL_4X6 || isPos80;

      await page.pdf({
        path: outputFilePath,
        printBackground: true,
        width: isPos80 ? '80mm' : isThermal ? '4in' : undefined,
        height: isPos80 ? '200mm' : isThermal ? '6in' : undefined,
        format: isThermal ? undefined : templateLayout.paperSize === MemoPaperSize.A5 ? 'A5' : 'A4',
        margin: isThermal
          ? { top: '2mm', bottom: '2mm', left: '2mm', right: '2mm' }
          : { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' },
      });
    } finally {
      if (page) {
        await page.close().catch(() => {});
      }
      activePages = Math.max(0, activePages - 1);
      jobsProcessedWithCurrentBrowser += 1;

      if (activePages === 0) {
        if (jobsProcessedWithCurrentBrowser >= workerConfig.pdf.maxJobsPerBrowser) {
          console.log(
            `[Worker - PDF] Reached ${jobsProcessedWithCurrentBrowser} PDFs on current Chromium. Recycling browser to prevent memory leaks.`,
          );
          await closeSharedBrowser();
        } else {
          scheduleIdleClose();
        }
      }
    }
  } catch (err: any) {
    console.warn(`[Worker - PDF] Puppeteer render failed, falling back to printable HTML: ${err.message}`);
    renderEngine = 'html-fallback';
    outputFileName = `invoice-${safeOrderId}.html`;
    outputFilePath = resolveContainedPath(outputFileName);
    fs.writeFileSync(outputFilePath, htmlContent, 'utf-8');
  }

  // 6. Update Order Status in Database (only mark printed when PDF rendered cleanly)
  if (renderEngine === 'puppeteer') {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        isMemoPrinted: true,
        memoPrintedAt: new Date(),
      },
    });
  }

  console.log(`[Worker - PDF] Successfully generated invoice (${renderEngine}) for order ${order.id}`);

  return {
    success: true,
    orderId: order.id,
    fileName: outputFileName,
    filePath: outputFilePath,
    engine: renderEngine,
    timestamp: new Date().toISOString(),
  };
}
