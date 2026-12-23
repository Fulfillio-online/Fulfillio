import {
  CatalogProductItem,
  ResellerMemoItem,
  WarehousePipelineOrder,
} from './types';

export const STORAGE_KEY_ORDERS = 'fulfillio_warehouse_pipeline_orders_v2';

export function makeProductThumb(bgHex: string, accentHex: string, badgeText: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
    <rect width="80" height="80" rx="18" fill="${bgHex}"/>
    <rect x="6" y="6" width="68" height="68" rx="14" fill="none" stroke="${accentHex}" stroke-width="2" stroke-opacity="0.35"/>
    <path d="M26 22 L34 18 L46 18 L54 22 L62 32 L54 38 L50 32 L50 58 L30 58 L30 32 L26 38 L18 32 Z" fill="${accentHex}" fill-opacity="0.22" stroke="${accentHex}" stroke-width="2.2" stroke-linejoin="round"/>
    <rect x="14" y="52" width="52" height="16" rx="6" fill="#090d16" fill-opacity="0.82"/>
    <text x="40" y="63" text-anchor="middle" fill="#ffffff" font-family="monospace" font-weight="700" font-size="10">${badgeText}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const PRODUCT_THUMBS = {
  HOODIE: makeProductThumb('#0f172a', '#10b981', 'HOODIE'),
  TEE: makeProductThumb('#1e1b4b', '#818cf8', 'TEE'),
  DENIM: makeProductThumb('#172554', '#38bdf8', 'DENIM'),
  BOOTS: makeProductThumb('#271c19', '#f59e0b', 'BOOTS'),
  POLO: makeProductThumb('#0f291e', '#34d399', 'POLO'),
  CARGO: makeProductThumb('#1a2e05', '#a3e635', 'CARGO'),
  SHIRT: makeProductThumb('#31102f', '#f472b6', 'SHIRT'),
  JACKET: makeProductThumb('#1c1917', '#fb923c', 'JACKET'),
};

export const INITIAL_PIPELINE_ORDERS: WarehousePipelineOrder[] = [];

export const MOCK_CATALOG_PRODUCTS: CatalogProductItem[] = [];

export const MOCK_RESELLER_MEMOS: ResellerMemoItem[] = [];

export const PRODUCT_CATALOG: CatalogProductItem[] = MOCK_CATALOG_PRODUCTS;
export const RESELLER_MEMOS: ResellerMemoItem[] = MOCK_RESELLER_MEMOS;

export const HOLD_REASON_PRESETS: string[] = [
  'Awaiting merchant stock delivery',
  'Product defect / quality inspection',
  'Item not found in assigned Bin',
  'Physical count mismatch vs system stock',
  'Damaged packaging or torn poly mailer',
  'Barcode sticker unscannable at dock',
  'Stock reserved by concurrent wave batch',
  'Awaiting merchant ASN stock delivery',
];
