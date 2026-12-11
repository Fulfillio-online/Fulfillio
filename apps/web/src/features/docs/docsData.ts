import {
  ApiCategoryDoc,
  ApiEndpointDoc,
  CodeLang,
  ErrorCodeDoc,
  OrderStatusDoc,
  WebhookEventDoc,
} from './types';

export const DEFAULT_API_BASE_URL = 'https://api.fulfillio.online/api';

export const ORDER_STATUS_LIFECYCLE: OrderStatusDoc[] = [
  {
    status: 'PENDING',
    label: 'Pending',
    tone: 'slate',
    description: 'Order received by Fulfillio and queued for stock & fraud validation.',
  },
  {
    status: 'ON_HOLD_STOCK',
    label: 'On Hold (Stock)',
    tone: 'amber',
    description: 'Insufficient warehouse stock for one or more SKU variants. Awaiting restock or backorder release.',
  },
  {
    status: 'ON_HOLD_FRAUD',
    label: 'On Hold (Fraud Shield)',
    tone: 'rose',
    description: 'Flagged by BD Courier Fraud Shield (delivery success ratio < 50%). Merchant confirmation required.',
  },
  {
    status: 'ALLOCATED',
    label: 'Allocated',
    tone: 'indigo',
    description: 'Warehouse stock atomically reserved. Ready for wave picking.',
  },
  {
    status: 'PICKING',
    label: 'Picking',
    tone: 'orange',
    description: 'Warehouse picker is collecting items from assigned shelf bins.',
  },
  {
    status: 'PACKED',
    label: 'Packed',
    tone: 'indigo',
    description: 'Every item barcode-verified, custom branded memo printed, and parcel sealed.',
  },
  {
    status: 'DISPATCHED',
    label: 'Dispatched',
    tone: 'orange',
    description: 'Handed over to courier (Steadfast, Pathao, or RedX) with live tracking code.',
  },
  {
    status: 'DELIVERED',
    label: 'Delivered',
    tone: 'emerald',
    description: 'Successfully delivered to customer. COD amount enters return-window settlement.',
  },
  {
    status: 'PARTIAL_DELIVERED',
    label: 'Partial Delivered',
    tone: 'amber',
    description: 'Customer accepted part of the order; remaining items are returned to warehouse.',
  },
  {
    status: 'RETURNED',
    label: 'Returned (RTO)',
    tone: 'rose',
    description: 'Parcel returned by courier. Undamaged units are QC-inspected and restocked automatically.',
  },
  {
    status: 'CANCELLED',
    label: 'Cancelled',
    tone: 'slate',
    description: 'Order cancelled prior to dispatch; all reserved warehouse stock is immediately released.',
  },
];

export const API_CATEGORIES: ApiCategoryDoc[] = [
  {
    id: 'auth-account',
    title: 'Auth & Merchant Account API',
    description:
      'Authenticate via JWT or API key, rotate your production API key, configure your outbound webhook URL, and fetch live merchant store KPIs.',
    endpoints: [
      {
        id: 'auth-login',
        category: 'auth-account',
        method: 'POST',
        path: '/auth/login',
        title: 'Merchant Login (Get Bearer JWT)',
        summary:
          'Authenticate with your merchant email and password to receive a short-lived Bearer JWT access token and a rotatable refresh token (required for rotating API keys, configuring webhooks, or managing payouts). Only APPROVED merchant accounts may sign in.',
        auth: 'PUBLIC',
        params: [
          { name: 'email', in: 'body', type: 'string', required: true, description: 'Registered merchant email address.', example: 'merchant@example.com' },
          { name: 'password', in: 'body', type: 'string', required: true, description: 'Account password.', example: '••••••••' },
        ],
        requestBody: {
          email: 'merchant@example.com',
          password: 'your_account_password',
        },
        responseExample: {
          accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          user: {
            id: 'usr_example_001',
            email: 'merchant@example.com',
            role: 'MERCHANT',
            merchantId: 'mrc_example_001',
            merchantCode: 'MC-XXXX',
            merchantStatus: 'APPROVED',
          },
        },
      },
      {
        id: 'auth-refresh',
        category: 'auth-account',
        method: 'POST',
        path: '/auth/refresh',
        title: 'Refresh Access Token (Token Rotation)',
        summary:
          'Exchange a valid refresh token for a fresh access token and a newly rotated refresh token. Prior refresh tokens are invalidated upon rotation.',
        auth: 'PUBLIC',
        badge: 'Token Rotation',
        params: [
          { name: 'refreshToken', in: 'body', type: 'string', required: true, description: 'Valid refresh JWT returned by /auth/login or a prior /auth/refresh call.', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
        ],
        requestBody: {
          refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
        },
        responseExample: {
          accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          user: {
            id: 'usr_example_001',
            email: 'merchant@example.com',
            role: 'MERCHANT',
            merchantId: 'mrc_example_001',
            merchantCode: 'MC-XXXX',
            merchantStatus: 'APPROVED',
          },
        },
      },
      {
        id: 'auth-logout',
        category: 'auth-account',
        method: 'POST',
        path: '/auth/logout',
        title: 'Revoke Session Tokens (Logout)',
        summary:
          'Invalidate the active Bearer access token and optionally revoke the accompanying refresh token so neither can be reused.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'refreshToken', in: 'body', type: 'string', required: false, description: 'Optional refresh JWT to revoke alongside the current access token.', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
        ],
        requestBody: {
          refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
        },
        responseExample: {
          success: true,
          revokedCount: 2,
        },
      },
      {
        id: 'auth-me',
        category: 'auth-account',
        method: 'GET',
        path: '/auth/me',
        title: 'Get Authenticated User Session',
        summary:
          'Return the verified identity claims associated with the active Bearer JWT access token.',
        auth: 'JWT',
        badge: 'JWT Only',
        responseExample: {
          sub: 'usr_example_001',
          email: 'merchant@example.com',
          role: 'MERCHANT',
          merchantId: 'mrc_example_001',
          merchantCode: 'MC-XXXX',
        },
      },
      {
        id: 'generate-api-key',
        category: 'auth-account',
        method: 'POST',
        path: '/auth/api-keys',
        title: 'Generate or Rotate Production API Key',
        summary:
          'Issue a new live X-Fulfillio-Api-Key for your store. Requires a Bearer JWT session (cannot be rotated using an existing storefront API key). The raw key is returned once and stored securely as a one-way hash.',
        auth: 'JWT',
        badge: 'JWT Only',
        responseExample: {
          apiKey: 'ful_live_your_generated_api_key_here',
          prefix: 'ful_live_xxxx',
          createdAt: '2026-11-30T18:00:00.000Z',
          note: 'Store this key safely; it will not be displayed again.',
        },
      },
      {
        id: 'merchant-profile',
        category: 'auth-account',
        method: 'GET',
        path: '/merchants/profile',
        title: 'Get Merchant Store Profile',
        summary:
          'Fetch your business profile, merchantCode, approval/KYC status, and webhook configuration. When called with a storefront API key, raw KYC documents and bank/bKash account numbers are automatically redacted.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          id: 'mrc_example_001',
          merchantCode: 'MC-XXXX',
          businessName: 'Example Store',
          status: 'APPROVED',
          kycStatus: 'VERIFIED',
          payoutStatus: 'VERIFIED',
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
          baseHandlingFee: 25,
        },
      },
      {
        id: 'merchant-dashboard',
        category: 'auth-account',
        method: 'GET',
        path: '/merchants/dashboard',
        title: 'Get Live Store KPI Summary',
        summary:
          'Retrieve real-time order counts, delivery success ratio, active SKUs, low-stock alerts, and pending COD totals.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          totalOrders: 1284,
          pendingOrders: 19,
          dispatchedOrders: 44,
          deliveredOrders: 1140,
          returnedOrders: 38,
          deliverySuccessRate: 96.7,
          activeProducts: 62,
          lowStockAlerts: 3,
        },
      },
      {
        id: 'configure-webhook',
        category: 'auth-account',
        method: 'POST',
        path: '/merchants/webhooks',
        title: 'Configure Outbound Webhook URL',
        summary:
          'Register or update the public HTTPS endpoint where Fulfillio dispatches HMAC-SHA256 signed events. Requires a Bearer JWT session; only publicly reachable HTTPS endpoints are accepted.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'webhookUrl', in: 'body', type: 'string (Public HTTPS URL)', required: true, description: 'Publicly reachable HTTPS endpoint on your website.', example: 'https://myshop.example.com/webhooks/fulfillio' },
        ],
        requestBody: {
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
        },
        responseExample: {
          success: true,
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
          webhookSecret: 'whsec_your_generated_signing_secret',
        },
      },
    ],
  },
  {
    id: 'orders',
    title: 'Orders API',
    description:
      'Submit single or bulk orders from your website, check live status, cancel pre-dispatch orders, and run BD Courier Fraud Shield checks before shipping.',
    endpoints: [
      {
        id: 'create-order',
        category: 'orders',
        method: 'POST',
        path: '/orders',
        title: 'Create Single Order',
        summary:
          'Ingest an order from your custom website, checkout page, or ERP. Automatically runs BD Courier Fraud Shield, atomically reserves warehouse stock, and assigns your custom memo template.',
        auth: 'JWT_OR_API_KEY',
        badge: 'Core',
        params: [
          { name: 'customerName', in: 'body', type: 'string', required: true, description: 'Full recipient name.', example: 'Tanvir Ahmed' },
          { name: 'customerPhone', in: 'body', type: 'string', required: true, description: '11-digit BD mobile number (01XXXXXXXXX). Used for courier & fraud ratio check.', example: '01711223344' },
          { name: 'customerAddress', in: 'body', type: 'string', required: true, description: 'Complete delivery address.', example: 'House 14, Road 7, Dhanmondi, Dhaka' },
          { name: 'city', in: 'body', type: 'string', required: false, description: 'Delivery city/district (e.g. Dhaka, Chattogram, Sylhet).', example: 'Dhaka' },
          { name: 'memoCode', in: 'body', type: 'string', required: true, description: 'Your custom invoice/memo template code (e.g. MEMO-DEFAULT).', example: 'MEMO-DEFAULT' },
          { name: 'externalOrderId', in: 'body', type: 'string', required: false, description: 'Your website invoice or order reference ID for idempotency & reconciliation.', example: 'WEB-2026-1042' },
          { name: 'idempotencyKey', in: 'body', type: 'string', required: false, description: 'Optional deduplication key (max 160 chars) to safely retry requests without creating duplicate orders.', example: 'idem_web_2026_1042' },
          { name: 'personalNote', in: 'body', type: 'string', required: false, description: 'Optional personal/gift message for the customer (max 1000 chars). Printed on a separate note card placed inside the parcel — NOT shown on the invoice or sent to the courier.', example: 'Happy Birthday! Hope you love this gift.' },
          { name: 'courierNote', in: 'body', type: 'string', required: false, description: 'Optional delivery instruction for the rider/courier (max 500 chars). Printed on the invoice/memo and forwarded to Steadfast, Pathao, or RedX.', example: 'Call before delivery; deliver after 4 PM' },
          { name: 'notes', in: 'body', type: 'string', required: false, description: 'Legacy general order note (max 1000 chars). Prefer personalNote and courierNote for explicit routing.', example: 'Fragile item' },
          { name: 'courierProvider', in: 'body', type: 'enum', required: false, description: 'Preferred courier: STEADFAST, PATHAO, REDX, PAPERFLY, or CUSTOM.', example: 'STEADFAST' },
          { name: 'codAmount', in: 'body', type: 'number', required: false, description: 'Cash-on-Delivery amount in BDT (৳) to collect from customer. Set 0 for prepaid.', example: '1450' },
          { name: 'deliveryFee', in: 'body', type: 'number', required: false, description: 'Delivery charge included in customer invoice.', example: '70' },
          { name: 'discount', in: 'body', type: 'number', required: false, description: 'Order discount in BDT.', example: '100' },
          { name: 'advancePayment', in: 'body', type: 'number', required: false, description: 'Prepaid / partial advance paid by customer via bKash/SSLCommerz.', example: '200' },
          { name: 'advancePaymentMethod', in: 'body', type: 'string', required: false, description: 'Payment channel used for advance payment (e.g. BKASH, NAGAD, SSLCOMMERZ).', example: 'BKASH' },
          { name: 'advanceTrxId', in: 'body', type: 'string', required: false, description: 'Transaction ID for the customer advance payment.', example: 'BKS9X21K88' },
          { name: 'paymentMethod', in: 'body', type: 'string', required: false, description: 'Payment method label (COD, BKASH, SSLCOMMERZ, CARD).', example: 'COD' },
          { name: 'allowBackorder', in: 'body', type: 'boolean', required: false, description: 'Allow order creation even if stock is currently insufficient (places order in ON_HOLD_STOCK).', example: 'false' },
          { name: 'items', in: 'body', type: 'array', required: true, description: 'Line items array. Each item requires sku (or variantId), quantity, and optional unitPrice.', example: '[{ "sku": "STORE-POLO-BLK-L", "quantity": 2, "unitPrice": 750 }]' },
        ],
        requestBody: {
          externalOrderId: 'WEB-2026-1042',
          customerName: 'Tanvir Ahmed',
          customerPhone: '01711223344',
          customerAddress: 'House 14, Road 7, Dhanmondi, Dhaka',
          city: 'Dhaka',
          memoCode: 'MEMO-DEFAULT',
          personalNote: 'Happy Birthday Tanvir! Wishing you all the best.',
          courierNote: 'Call before delivery; deliver after 4 PM',
          courierProvider: 'STEADFAST',
          paymentMethod: 'COD',
          deliveryFee: 70,
          discount: 100,
          advancePayment: 0,
          codAmount: 1470,
          items: [
            {
              sku: 'STORE-POLO-BLK-L',
              title: 'Premium Cotton Polo - Black (L)',
              quantity: 2,
              unitPrice: 750,
            },
          ],
        },
        responseExample: {
          id: 'ord_91f8c2a0-4b21-4e77-b310-8a7c12d90e11',
          orderNumber: 'ORD-2026-8841',
          externalOrderId: 'WEB-2026-1042',
          status: 'ALLOCATED',
          memoCode: 'MEMO-DEFAULT',
          personalNote: 'Happy Birthday Tanvir! Wishing you all the best.',
          courierNote: 'Call before delivery; deliver after 4 PM',
          courierProvider: 'STEADFAST',
          customerName: 'Tanvir Ahmed',
          customerPhone: '01711223344',
          codAmount: 1470,
          totalAmount: 1470,
          fraudCheck: {
            successRatio: 92,
            riskLevel: 'SAFE',
          },
          createdAt: '2026-11-30T15:30:00.000Z',
        },
        errorExample: {
          statusCode: 400,
          message: 'Order must have a valid custom memo template (memoCode is required).',
          error: 'Bad Request',
        },
        notes: [
          'If the customer phone has a fraud success ratio below 50%, the order is automatically placed in ON_HOLD_FRAUD so you can call and confirm before dispatch.',
          'Stock is atomically reserved upon creation; if any SKU lacks stock, status becomes ON_HOLD_STOCK.',
          'personalNote prints on a separate inside-parcel customer note card at the packing station, whereas courierNote prints on the invoice/memo and is sent to the courier portal.',
        ],
      },
      {
        id: 'bulk-create-orders',
        category: 'orders',
        method: 'POST',
        path: '/orders/bulk',
        title: 'Bulk Create Orders',
        summary:
          'Push up to 500 orders in a single API call. Ideal for batch checkout sync, Facebook commerce imports, or nightly ERP syncs.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'orders', in: 'body', type: 'array', required: true, description: 'Array of order objects matching the Create Single Order schema (max 500 items per request).' },
        ],
        requestBody: {
          orders: [
            {
              externalOrderId: 'WEB-1043',
              customerName: 'Nusrat Jahan',
              customerPhone: '01819223344',
              customerAddress: 'Sector 4, Road 12, Uttara, Dhaka',
              city: 'Dhaka',
              memoCode: 'MEMO-DEFAULT',
              personalNote: 'Thank you for shopping with us!',
              courierNote: 'Ring bell at 2nd floor gate',
              courierProvider: 'PATHAO',
              codAmount: 980,
              items: [{ sku: 'STORE-BAG-BRN', quantity: 1, unitPrice: 920 }],
            },
            {
              externalOrderId: 'WEB-1044',
              customerName: 'Mahmudul Hasan',
              customerPhone: '01911556677',
              customerAddress: 'Agrabad C/A, Chattogram',
              city: 'Chattogram',
              memoCode: 'MEMO-DEFAULT',
              courierProvider: 'STEADFAST',
              codAmount: 1620,
              items: [{ sku: 'STORE-SHOE-42', quantity: 1, unitPrice: 1500 }],
            },
          ],
        },
        responseExample: {
          total: 2,
          succeeded: 2,
          failed: 0,
          results: [
            { externalOrderId: 'WEB-1043', orderId: 'ord_a1b2...', orderNumber: 'ORD-2026-8842', status: 'ALLOCATED', success: true },
            { externalOrderId: 'WEB-1044', orderId: 'ord_c3d4...', orderNumber: 'ORD-2026-8843', status: 'ALLOCATED', success: true },
          ],
        },
      },
      {
        id: 'list-orders',
        category: 'orders',
        method: 'GET',
        path: '/orders',
        title: 'List & Filter Orders',
        summary:
          'Retrieve paginated orders for your store with filters for status, courier, date range, and free-text search (order number, phone, or customer name).',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'status', in: 'query', type: 'OrderStatus', required: false, description: 'Filter by lifecycle status (e.g. ALLOCATED, DISPATCHED, DELIVERED).', example: 'DISPATCHED' },
          { name: 'search', in: 'query', type: 'string', required: false, description: 'Search by order number, externalOrderId, customer name, or phone.', example: '01711223344' },
          { name: 'courier', in: 'query', type: 'string', required: false, description: 'Filter by courier provider (STEADFAST, PATHAO, REDX).', example: 'STEADFAST' },
          { name: 'dateFrom', in: 'query', type: 'ISO-8601', required: false, description: 'Start date filter (YYYY-MM-DD).', example: '2026-11-01' },
          { name: 'dateTo', in: 'query', type: 'ISO-8601', required: false, description: 'End date filter (YYYY-MM-DD).', example: '2026-11-30' },
          { name: 'page', in: 'query', type: 'number', required: false, description: 'Page number (default: 1).', example: '1' },
          { name: 'limit', in: 'query', type: 'number', required: false, description: 'Items per page (1–500, default: 50).', example: '20' },
        ],
        responseExample: {
          items: [
            {
              id: 'ord_91f8c2a0',
              orderNumber: 'ORD-2026-8841',
              externalOrderId: 'WEB-2026-1042',
              status: 'DISPATCHED',
              customerName: 'Tanvir Ahmed',
              customerPhone: '01711223344',
              personalNote: 'Happy Birthday Tanvir! Wishing you all the best.',
              courierNote: 'Call before delivery; deliver after 4 PM',
              courierProvider: 'STEADFAST',
              trackingCode: 'SF-98451230',
              codAmount: 1470,
              createdAt: '2026-11-30T15:30:00.000Z',
            },
          ],
          total: 142,
          page: 1,
          limit: 20,
          totalPages: 8,
        },
      },
      {
        id: 'get-order',
        category: 'orders',
        method: 'GET',
        path: '/orders/:id',
        title: 'Get Single Order Details',
        summary:
          'Fetch full order metadata, line items, barcode verification status, courier consignment info, and fulfillment timeline.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID or Order Number.', example: 'ord_91f8c2a0' },
        ],
        responseExample: {
          id: 'ord_91f8c2a0',
          orderNumber: 'ORD-2026-8841',
          externalOrderId: 'WEB-2026-1042',
          status: 'PACKED',
          memoCode: 'MEMO-DEFAULT',
          personalNote: 'Happy Birthday Tanvir! Wishing you all the best.',
          courierNote: 'Call before delivery; deliver after 4 PM',
          courierProvider: 'STEADFAST',
          trackingCode: 'SF-98451230',
          customerName: 'Tanvir Ahmed',
          customerPhone: '01711223344',
          customerAddress: 'House 14, Road 7, Dhanmondi, Dhaka',
          codAmount: 1470,
          isMemoPrinted: true,
          items: [
            {
              id: 'oi_112',
              sku: 'STORE-POLO-BLK-L',
              title: 'Premium Cotton Polo - Black (L)',
              quantity: 2,
              unitPrice: 750,
              isVerified: true,
            },
          ],
        },
      },
      {
        id: 'cancel-order',
        category: 'orders',
        method: 'POST',
        path: '/orders/:id/cancel',
        title: 'Cancel Order & Release Stock',
        summary:
          'Cancel an order before courier dispatch. Reserved warehouse inventory is immediately unlocked and returned to available stock.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Order ID to cancel.', example: 'ord_91f8c2a0' },
          { name: 'reason', in: 'body', type: 'string', required: false, description: 'Cancellation reason for audit trail.', example: 'Customer requested cancellation on phone' },
        ],
        requestBody: {
          reason: 'Customer requested cancellation before dispatch',
        },
        responseExample: {
          id: 'ord_91f8c2a0',
          status: 'CANCELLED',
          stockReleased: true,
          cancelledAt: '2026-11-30T16:10:00.000Z',
        },
      },
      {
        id: 'fraud-check',
        category: 'orders',
        method: 'GET',
        path: '/orders/fraud-check/:phone',
        title: 'BD Courier Fraud & Delivery Ratio Shield',
        summary:
          'Check any Bangladeshi customer phone number across Steadfast, Pathao, RedX, and Fulfillio historical delivery records before confirming COD orders on your website.',
        auth: 'JWT_OR_API_KEY',
        badge: 'BD Shield',
        params: [
          { name: 'phone', in: 'path', type: 'string', required: true, description: 'Customer 11-digit BD mobile number.', example: '01711223344' },
        ],
        responseExample: {
          phone: '01711223344',
          totalParcels: 24,
          deliveredParcels: 22,
          cancelledParcels: 2,
          successRatio: 92,
          riskLevel: 'SAFE',
          couriers: {
            steadfast: { delivered: 12, cancelled: 1 },
            pathao: { delivered: 7, cancelled: 1 },
            redx: { delivered: 3, cancelled: 0 },
          },
        },
        notes: [
          'riskLevel values: SAFE (>= 75% success), MODERATE_RISK (50–74%), HIGH_RISK_FRAUD (< 50%).',
          'Use this at your website checkout to require advance delivery charge for HIGH_RISK_FRAUD buyers.',
        ],
      },
    ],
  },
  {
    id: 'inventory',
    title: 'Products & Inventory API',
    description:
      'Keep your storefront stock synced in real time with Fulfillio warehouse shelves, create products with SKU variants, and check checkout eligibility.',
    endpoints: [
      {
        id: 'list-products',
        category: 'inventory',
        method: 'GET',
        path: '/inventory/products',
        title: 'List Products & Real-Time Stock',
        summary:
          'Returns all products, SKU variants, available warehouse quantities, reserved counts, and assigned bin codes scoped to your authenticated store.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          products: [
            {
              id: 'prod_881a',
              title: 'Premium Cotton Polo',
              baseSku: 'POLO-01',
              status: 'ACTIVE',
              sellingPrice: 750,
              variants: [
                {
                  id: 'var_991',
                  sku: 'STORE-POLO-BLK-L',
                  title: 'Black / L',
                  price: 750,
                  availableStock: 48,
                  reservedStock: 4,
                  defaultBinCode: 'A-02-04',
                },
              ],
            },
          ],
        },
      },
      {
        id: 'create-product',
        category: 'inventory',
        method: 'POST',
        path: '/inventory/products',
        title: 'Create Product with Variants',
        summary:
          'Register a new product catalog item and its SKU variants directly from your website admin or ERP.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'title', in: 'body', type: 'string', required: true, description: 'Product title.', example: 'Premium Cotton Polo' },
          { name: 'baseSku', in: 'body', type: 'string', required: true, description: 'Unique base SKU identifier.', example: 'POLO-01' },
          { name: 'sellingPrice', in: 'body', type: 'number', required: false, description: 'Default retail selling price in BDT.', example: '750' },
          { name: 'variants', in: 'body', type: 'array', required: true, description: 'List of variant objects (title, variantCode, price, initialStock).' },
        ],
        requestBody: {
          title: 'Premium Cotton Polo',
          baseSku: 'POLO-01',
          category: 'Apparel',
          sellingPrice: 750,
          weight: '0.25kg',
          variants: [
            { title: 'Black - Large', variantCode: 'BLK-L', price: 750, initialStock: 0 },
            { title: 'Navy - Medium', variantCode: 'NVY-M', price: 750, initialStock: 0 },
          ],
        },
        responseExample: {
          id: 'prod_881a',
          title: 'Premium Cotton Polo',
          baseSku: 'POLO-01',
          status: 'PENDING_APPROVAL',
          variants: [
            { id: 'var_991', sku: 'STORE-POLO-01-BLK-L', title: 'Black - Large', price: 750 },
            { id: 'var_992', sku: 'STORE-POLO-01-NVY-M', title: 'Navy - Medium', price: 750 },
          ],
        },
      },
      {
        id: 'order-eligibility',
        category: 'inventory',
        method: 'GET',
        path: '/inventory/products/:id/order-eligibility',
        title: 'Check Live Order Eligibility',
        summary:
          'Verify whether a product is active and has enough unreserved warehouse stock before letting a customer complete checkout.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID.', example: 'prod_881a' },
          { name: 'quantity', in: 'query', type: 'number', required: false, description: 'Requested checkout quantity (default: 1).', example: '2' },
        ],
        responseExample: {
          eligible: true,
          productId: 'prod_881a',
          requestedQuantity: 2,
          availableQuantity: 48,
          status: 'ACTIVE',
        },
      },
      {
        id: 'request-restock',
        category: 'inventory',
        method: 'POST',
        path: '/inventory/products/:id/request-restock',
        title: 'Submit Restock Request',
        summary:
          'Notify the Fulfillio warehouse dock that you are sending incoming replenishment inventory for a product.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID.', example: 'prod_881a' },
          { name: 'requestedQuantity', in: 'body', type: 'number', required: true, description: 'Expected units being sent to warehouse.', example: '100' },
          { name: 'estimatedDeliveryDate', in: 'body', type: 'ISO-8601', required: false, description: 'Expected arrival date at Fulfillio hub.', example: '2026-12-03' },
          { name: 'notes', in: 'body', type: 'string', required: false, description: 'Challan or carrier notes.' },
        ],
        requestBody: {
          requestedQuantity: 100,
          estimatedDeliveryDate: '2026-12-03',
          notes: 'Sending 2 cartons via Sundarban Courier',
        },
        responseExample: {
          id: 'rstk_5021',
          productId: 'prod_881a',
          requestedQuantity: 100,
          status: 'REQUESTED',
          createdAt: '2026-11-30T15:45:00.000Z',
        },
      },
      {
        id: 'get-product',
        category: 'inventory',
        method: 'GET',
        path: '/inventory/products/:id',
        title: 'Get Single Product & Bin Locations',
        summary:
          'Fetch complete details for a single product including all SKU variants, available vs reserved stock, pricing, and warehouse shelf bin codes.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID.', example: 'prod_881a' },
        ],
        responseExample: {
          id: 'prod_881a',
          title: 'Premium Cotton Polo',
          baseSku: 'POLO-01',
          status: 'ACTIVE',
          sellingPrice: 750,
          variants: [
            { id: 'var_991', sku: 'STORE-POLO-BLK-L', title: 'Black / L', availableStock: 48, reservedStock: 4, defaultBinCode: 'A-02-04' },
          ],
        },
      },
      {
        id: 'update-product',
        category: 'inventory',
        method: 'PATCH',
        path: '/inventory/products/:id',
        title: 'Update Product & Variant Pricing',
        summary:
          'Sync updated product titles, descriptions, selling prices, or images from your storefront CMS to Fulfillio.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID or baseSku.', example: 'prod_881a' },
        ],
        requestBody: {
          title: 'Premium Cotton Polo (2026 Edition)',
          sellingPrice: 790,
          weight: '0.26kg',
        },
        responseExample: {
          id: 'prod_881a',
          title: 'Premium Cotton Polo (2026 Edition)',
          sellingPrice: 790,
          updatedAt: '2026-11-30T18:20:00.000Z',
        },
      },
      {
        id: 'request-stock-return',
        category: 'inventory',
        method: 'POST',
        path: '/inventory/products/:id/request-return',
        title: 'Request Warehouse Stock Return to Merchant',
        summary:
          'Request Fulfillio warehouse staff to pull unsold or seasonal units off the shelf and dispatch them back to your office/store.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID.', example: 'prod_881a' },
          { name: 'requestedQuantity', in: 'body', type: 'number', required: true, description: 'Units to return to merchant.', example: '25' },
          { name: 'returnReason', in: 'body', type: 'string', required: true, description: 'Reason for pulling stock back.', example: 'End of winter season clearance' },
        ],
        requestBody: {
          requestedQuantity: 25,
          returnReason: 'End of winter season clearance',
          notes: 'Please pack in master carton for pickup',
        },
        responseExample: {
          id: 'retreq_309',
          productId: 'prod_881a',
          requestedQuantity: 25,
          status: 'REQUESTED',
          createdAt: '2026-11-30T18:25:00.000Z',
        },
      },
    ],
  },
  {
    id: 'inbound',
    title: 'Inbound Stock (ASN) API',
    description:
      'Create Advance Shipping Notices (ASN) before sending cartons to Fulfillio hubs and track dock receiving & put-away status.',
    endpoints: [
      {
        id: 'create-inbound',
        category: 'inbound',
        method: 'POST',
        path: '/inbound',
        title: 'Create Inbound Shipment (ASN)',
        summary:
          'Notify the warehouse receiving dock of an incoming carton shipment with expected variant quantities and carrier tracking.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'carrierName', in: 'body', type: 'string', required: true, description: 'Transport or courier name delivering your cartons.', example: 'Sundarban Courier' },
          { name: 'trackingReference', in: 'body', type: 'string', required: false, description: 'Challan or carrier tracking number.', example: 'SBC-774120' },
          { name: 'expectedArrivalDate', in: 'body', type: 'ISO-8601', required: true, description: 'Expected dock arrival date.', example: '2026-12-04' },
          { name: 'items', in: 'body', type: 'array', required: true, description: 'Array of { variantId, expectedQuantity, assignedBinCode? }.' },
        ],
        requestBody: {
          carrierName: 'Sundarban Courier',
          trackingReference: 'SBC-774120',
          expectedArrivalDate: '2026-12-04',
          notes: '3 sealed cartons — fragile labels attached',
          items: [
            { variantId: 'var_991', expectedQuantity: 100 },
            { variantId: 'var_992', expectedQuantity: 50 },
          ],
        },
        responseExample: {
          id: 'asn_4410',
          asnCode: 'ASN-2026-0194',
          status: 'IN_TRANSIT',
          carrierName: 'Sundarban Courier',
          expectedArrivalDate: '2026-12-04',
          totalExpectedUnits: 150,
        },
      },
      {
        id: 'list-inbound',
        category: 'inbound',
        method: 'GET',
        path: '/inbound',
        title: 'List Inbound Shipments (ASNs)',
        summary:
          'Check the status of all your incoming warehouse shipments, received good counts, damaged counts, and assigned shelf bins.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          shipments: [
            {
              id: 'asn_4410',
              asnCode: 'ASN-2026-0194',
              status: 'COMPLETED',
              carrierName: 'Sundarban Courier',
              receivedAt: '2026-12-04T11:30:00.000Z',
              items: [
                { variantId: 'var_991', sku: 'STORE-POLO-BLK-L', expectedQuantity: 100, receivedGoodQuantity: 99, receivedDamagedQuantity: 1, assignedBinCode: 'A-02-04' },
              ],
            },
          ],
        },
      },
    ],
  },
  {
    id: 'tracking',
    title: 'Tracking & Shipping API',
    description:
      'Embed live parcel tracking directly on your own website so customers never leave your brand to check delivery progress.',
    endpoints: [
      {
        id: 'public-tracking',
        category: 'tracking',
        method: 'GET',
        path: '/shipping/tracking/:code',
        title: 'Public Live Parcel Tracking',
        summary:
          'Look up live warehouse & courier tracking status by tracking code, consignment ID, or order number. Safe to call directly from your storefront frontend.',
        auth: 'PUBLIC',
        badge: 'No Auth',
        params: [
          { name: 'code', in: 'path', type: 'string', required: true, description: 'Tracking code (e.g. SF-98451230) or Fulfillio order number (ORD-2026-8841).', example: 'SF-98451230' },
        ],
        responseExample: {
          trackingCode: 'SF-98451230',
          trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
          status: 'DISPATCHED',
          courierDeliveryStatus: 'in_transit',
          courier: 'STEADFAST',
          merchant: 'Example Store',
          customerCity: 'Dhaka',
          updatedAt: '2026-11-30T17:12:00.000Z',
        },
        notes: [
          'Standard public rate limits apply. Customer phone, street address, and COD financials are intentionally omitted from public responses.',
        ],
      },
      {
        id: 'tracking-history',
        category: 'tracking',
        method: 'GET',
        path: '/shipping/orders/:orderId/tracking-history',
        title: 'Detailed Order Tracking Timeline',
        summary:
          'Fetch complete courier webhook events and warehouse scan timestamps for your store order.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'orderId', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID.', example: 'ord_example_001' },
        ],
        responseExample: {
          orderId: 'ord_example_001',
          provider: 'STEADFAST',
          steps: [
            { status: 'picked_up', message: 'Parcel picked up from Dhaka Fulfillio Hub', timestamp: '2026-11-30T15:05:00.000Z' },
            { status: 'in_transit', message: 'Arrived at Dhanmondi Delivery Hub', timestamp: '2026-11-30T17:12:00.000Z' },
          ],
        },
      },
      {
        id: 'courier-return-request',
        category: 'tracking',
        method: 'POST',
        path: '/shipping/orders/:orderId/return-request',
        title: 'Create Courier Return Request',
        summary:
          'Instruct the courier (Steadfast / Pathao / RedX) to recall an in-transit parcel belonging to your store back to Fulfillio warehouse.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'orderId', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID.', example: 'ord_example_001' },
          { name: 'reason', in: 'body', type: 'string', required: false, description: 'Reason for courier recall/return.', example: 'Customer rescheduled and cancelled delivery' },
        ],
        requestBody: {
          reason: 'Customer cancelled delivery while parcel in transit',
        },
        responseExample: {
          success: true,
          orderId: 'ord_example_001',
          courierProvider: 'STEADFAST',
          returnRequestStatus: 'PENDING',
          requestedAt: '2026-11-30T19:00:00.000Z',
        },
      },
    ],
  },
  {
    id: 'memos-returns',
    title: 'Memos & Returns API',
    description:
      'Create, manage, and retrieve branded invoice/memo templates stored securely on Fulfillio for order attribution, and monitor returned (RTO) parcels & stock recovery.',
    endpoints: [
      {
        id: 'list-memos',
        category: 'memos-returns',
        method: 'GET',
        path: '/memos',
        title: 'List Custom Memo Templates',
        summary:
          'Fetch all persisted branded invoice/packing-slip templates and their immutable memoCode values so your checkout can attach the right memo per campaign or brand.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          templates: [
            { id: 'memo_1', memoCode: 'MEMO-DEFAULT', name: 'Standard 4x6 Thermal', isDefault: true, paperSize: 'THERMAL_4X6' },
            { id: 'memo_2', memoCode: 'MEMO-EID-PROMO', name: 'Eid Thank-You Slip', isDefault: false, paperSize: 'A5' },
          ],
        },
      },
      {
        id: 'create-memo',
        category: 'memos-returns',
        method: 'POST',
        path: '/memos',
        title: 'Create Custom Memo Template',
        summary:
          'Save a new branded invoice/packing-slip template with a unique memoCode (or auto-generated code) and optional store logo for order attribution and warehouse printing.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        params: [
          { name: 'name', in: 'body', type: 'string', required: true, description: 'Human-readable template name.', example: 'Eid Promo Thermal Slip' },
          { name: 'memoCode', in: 'body', type: 'string', required: false, description: 'Unique immutable template code (auto-generated as MEMO-XXXXXX if omitted).', example: 'MEMO-EID-PROMO' },
          { name: 'isDefault', in: 'body', type: 'boolean', required: false, description: 'Set as the default memo template for your store (unsets previous default).', example: 'false' },
          { name: 'logoUrl', in: 'body', type: 'string', required: false, description: 'Optional store/brand logo as a public https:// image URL or base64 data URI (data:image/png|jpeg|webp|gif;base64,..., max 2 MB). Automatically synced with layout.logoUrl and layout.header.logoUrl.', example: 'https://cdn.example.com/brand-logo.png' },
          { name: 'layout', in: 'body', type: 'object', required: true, description: 'JSON template layout configuration (header, fields, footer, paperSize). Supports layout.logoUrl and layout.header.logoUrl (kept in sync automatically).' },
        ],
        requestBody: {
          memoCode: 'MEMO-EID-PROMO',
          name: 'Eid Promo Thermal Slip',
          isDefault: false,
          layout: {
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo.png',
              storeName: 'Example Store',
              brandColor: '#F97316',
              phone: '01700000000',
            },
            fields: {
              showBarcode: true,
              showCustomerNotes: true,
              showSKU: true,
              showUnitPrice: true,
              showTaxTotal: false,
            },
            footer: {
              thankYouMessage: 'Enjoy 10% off your next order with code EID10.',
            },
            paperSize: 'THERMAL_4X6',
          },
        },
        responseExample: {
          id: 'memo_2',
          merchantId: 'mrc_example_001',
          memoCode: 'MEMO-EID-PROMO',
          name: 'Eid Promo Thermal Slip',
          isDefault: false,
          layout: {
            logoUrl: 'https://cdn.example.com/brand-logo.png',
            paperSize: 'THERMAL_4X6',
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo.png',
              storeName: 'Example Store',
              brandColor: '#F97316',
              phone: '01700000000',
            },
          },
          createdAt: '2026-12-05T10:15:00.000Z',
        },
        notes: [
          'Logos accept public HTTPS URLs or raster base64 data URIs (PNG, JPEG, WEBP, GIF up to 2 MB). SVG and unsafe schemes (javascript:, http:// in production, private/internal IPs) are rejected.',
          'Prefer uploading a raw image file instead of base64 JSON? Create the memo first, then call POST /api/memos/:id/logo with multipart/form-data.',
        ],
      },
      {
        id: 'update-memo',
        category: 'memos-returns',
        method: 'PATCH',
        path: '/memos/:id',
        title: 'Update Custom Memo Template',
        summary:
          'Edit an existing custom memo template (name, paper size, store branding, logo, footer note, or default flag). The template memoCode stays immutable so existing orders and webhook mappings remain intact.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Memo Template ID to update.', example: 'memo_2' },
          { name: 'name', in: 'body', type: 'string', required: false, description: 'Updated human-readable template name.', example: 'Eid Promo Thermal Slip (v2)' },
          { name: 'isDefault', in: 'body', type: 'boolean', required: false, description: 'Promote this template as the store default (unsets previous default).', example: 'true' },
          { name: 'logoUrl', in: 'body', type: 'string', required: false, description: 'Shortcut to update or clear the template logo (https:// URL or data:image/...;base64,..., max 2 MB). Pass "" to remove the logo.', example: 'https://cdn.example.com/brand-logo-v2.png' },
          { name: 'layout', in: 'body', type: 'object', required: false, description: 'Partial JSON template layout to merge with existing config (header, fields, footer, paperSize). Updating logoUrl at any level syncs layout.logoUrl and layout.header.logoUrl; pass "" to remove.' },
        ],
        requestBody: {
          name: 'Eid Promo Thermal Slip (v2)',
          isDefault: true,
          layout: {
            resellerName: 'Example Store BD',
            phone: '01700000000',
            address: 'House 12, Road 5, Dhanmondi, Dhaka',
            note: 'Thank you for shopping! Exchange within 7 days with invoice.',
            paperSize: 'THERMAL_4X6',
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo-v2.png',
              storeName: 'Example Store BD',
              brandColor: '#F97316',
              phone: '01700000000',
              address: 'House 12, Road 5, Dhanmondi, Dhaka',
            },
            fields: {
              showBarcode: true,
              showCustomerNotes: true,
              showSKU: true,
              showUnitPrice: true,
              showTaxTotal: false,
            },
            footer: {
              thankYouMessage: 'Thank you for shopping! Exchange within 7 days with invoice.',
            },
          },
        },
        responseExample: {
          id: 'memo_2',
          merchantId: 'mrc_example_001',
          memoCode: 'MEMO-EID-PROMO',
          name: 'Eid Promo Thermal Slip (v2)',
          isDefault: true,
          layout: {
            resellerName: 'Example Store BD',
            phone: '01700000000',
            address: 'House 12, Road 5, Dhanmondi, Dhaka',
            note: 'Thank you for shopping! Exchange within 7 days with invoice.',
            logoUrl: 'https://cdn.example.com/brand-logo-v2.png',
            paperSize: 'THERMAL_4X6',
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo-v2.png',
              storeName: 'Example Store BD',
            },
          },
          createdAt: '2026-12-05T10:15:00.000Z',
          updatedAt: '2026-12-10T03:00:00.000Z',
        },
        errorExample: {
          statusCode: 404,
          errorCode: 'NOT_FOUND',
          message: "Memo template 'memo_2' not found.",
          path: '/api/memos/memo_2',
        },
        notes: [
          'memoCode is immutable after creation and cannot be included in the PATCH body (sending memoCode returns 400 Bad Request).',
          'Partial updates are supported: omitted top-level fields and omitted layout keys preserve their existing values.',
          'Updating logoUrl at any level (top-level logoUrl, layout.logoUrl, or layout.header.logoUrl) synchronizes both layout fields. Passing logoUrl: "" removes the logo and sets header.showLogo: false.',
          'Strictly tenant-scoped — callers can only update memo templates belonging to their authenticated merchant store.',
        ],
      },
      {
        id: 'upload-memo-logo',
        category: 'memos-returns',
        method: 'POST',
        path: '/memos/:id/logo',
        title: 'Upload or Attach Memo Brand Logo',
        summary:
          'Upload a raster brand logo file directly via multipart/form-data (field "file") OR attach a public HTTPS logo URL / base64 data URI via JSON. Automatically updates layout.logoUrl, layout.header.logoUrl, and sets header.showLogo: true.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        multipartFileField: 'file',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Memo Template ID to attach the logo to.', example: 'memo_2' },
          { name: 'file', in: 'body', type: 'file (multipart/form-data)', required: false, description: 'Binary image upload (PNG, JPEG, WEBP, or GIF; max 2 MB). Validated by magic bytes on the server.', example: 'brand-logo.png' },
          { name: 'logoUrl', in: 'body', type: 'string (JSON alternative)', required: false, description: 'Public https:// image URL or base64 data URI when sending application/json instead of multipart file.', example: 'https://cdn.example.com/brand-logo.png' },
          { name: 'base64Data', in: 'body', type: 'string (JSON alternative)', required: false, description: 'Alias for base64 raster image Data URI (data:image/png;base64,...).', example: 'data:image/png;base64,iVBORw0KGgo...' },
        ],
        requestBody: {
          logoUrl: 'https://cdn.example.com/brand-logo.png',
        },
        responseExample: {
          id: 'memo_2',
          merchantId: 'mrc_example_001',
          memoCode: 'MEMO-EID-PROMO',
          name: 'Eid Promo Thermal Slip',
          logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
          layout: {
            logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
            paperSize: 'THERMAL_4X6',
            header: {
              showLogo: true,
              logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
              storeName: 'Example Store',
            },
          },
          updatedAt: '2026-12-10T03:30:00.000Z',
        },
        errorExample: {
          statusCode: 400,
          errorCode: 'BAD_REQUEST',
          message: 'Unsupported logo image format. Only PNG, JPEG, WEBP, and GIF raster images are allowed.',
          path: '/api/memos/memo_2/logo',
        },
        notes: [
          'Supports both multipart/form-data (binary file in field "file") and application/json ({ "logoUrl": "..." } or { "base64Data": "..." }).',
          'Maximum file size is 2 MB. Uploaded files are magic-byte verified (PNG, JPEG, WEBP, GIF only — SVG files are blocked).',
          'Both thermal 4x6 stickers and worker-rendered PDF invoices automatically render the attached logo.',
        ],
      },
      {
        id: 'remove-memo-logo',
        category: 'memos-returns',
        method: 'DELETE',
        path: '/memos/:id/logo',
        title: 'Remove Memo Brand Logo',
        summary:
          'Clear the brand logo from an existing custom memo template and disable header.showLogo without modifying other layout fields.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Memo Template ID.', example: 'memo_2' },
        ],
        responseExample: {
          id: 'memo_2',
          memoCode: 'MEMO-EID-PROMO',
          logoUrl: '',
          layout: {
            logoUrl: '',
            header: {
              showLogo: false,
              logoUrl: '',
            },
          },
          updatedAt: '2026-12-10T03:32:00.000Z',
        },
      },
      {
        id: 'set-default-memo',
        category: 'memos-returns',
        method: 'PATCH',
        path: '/memos/:id/default',
        title: 'Set Default Memo Template',
        summary:
          'Mark an existing memo template as the default invoice design for your store when orders do not specify a custom memoCode.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Memo Template ID.', example: 'memo_2' },
        ],
        responseExample: {
          id: 'memo_2',
          memoCode: 'MEMO-EID-PROMO',
          name: 'Eid Promo Thermal Slip',
          isDefault: true,
        },
      },
      {
        id: 'delete-memo',
        category: 'memos-returns',
        method: 'DELETE',
        path: '/memos/:id',
        title: 'Delete Custom Memo Template',
        summary:
          'Permanently delete a custom memo template belonging to your store.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Memo Template ID to delete.', example: 'memo_2' },
        ],
        responseExample: {
          deleted: true,
          id: 'memo_2',
        },
      },
      {
        id: 'preview-memo',
        category: 'memos-returns',
        method: 'GET',
        path: '/memos/preview/:orderId',
        title: 'Preview Compiled Order Invoice',
        summary:
          'Compile and return the structured invoice data rendered for one of your store orders, including courierNote, line items, and financials. Strictly authenticated and tenant-isolated to protect customer PII.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'orderId', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID belonging to your store.', example: 'ord_example_001' },
        ],
        responseExample: {
          orderId: 'ord_example_001',
          memoCode: 'MEMO-DEFAULT',
          merchant: { name: 'Example Store', phone: '01700000000' },
          customer: {
            name: 'Tanvir Ahmed',
            phone: '01711223344',
            address: 'House 14, Road 7, Dhanmondi, Dhaka',
            city: 'Dhaka',
          },
          courierNote: 'Call before delivery; deliver after 4 PM',
          items: [
            {
              productTitle: 'Premium Cotton Polo',
              variantLabel: 'Black / L',
              sku: 'STORE-POLO-BLK-L',
              quantity: 2,
              unitPrice: 750,
              total: 1500,
            },
          ],
          financials: {
            subtotal: 1500,
            deliveryFee: 70,
            discount: 100,
            totalAmount: 1470,
            advancePayment: 0,
            codAmount: 1470,
            paymentMethod: 'COD',
          },
          compiledAt: '2026-12-05T11:20:00.000Z',
        },
        notes: [
          'Only courierNote is included in the compiled invoice payload. Any personalNote on the order is printed separately on an inside-parcel customer note card.',
        ],
      },
      {
        id: 'create-return-request',
        category: 'memos-returns',
        method: 'POST',
        path: '/returns/requests',
        title: 'Submit Order Return Request',
        summary:
          'Submit a customer return request from your external storefront (e.g. Supplyro) or portal. Fulfillio warehouse assigns a pickup courier, tracks return transit, and dispatches order.return_updated webhooks when arrived and marked RESTOCKED or UNSELLABLE.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        params: [
          { name: 'orderId', in: 'body', type: 'string', required: true, description: 'Fulfillio Order ID or externalOrderId belonging to your store.', example: 'WEB-2026-1042' },
          { name: 'reason', in: 'body', type: 'string', required: false, description: 'Reason for the return request.', example: 'Customer requested exchange / return' },
          { name: 'source', in: 'body', type: 'string', required: false, description: 'Origin label (defaults to API when using API key).', example: 'SUPPLYRO' },
        ],
        requestBody: {
          orderId: 'WEB-2026-1042',
          reason: 'Customer requested return after delivery',
          source: 'SUPPLYRO',
        },
        responseExample: {
          id: 'ret_req_001',
          orderId: 'ord_example_001',
          status: 'RETURN_REQUESTED',
          source: 'SUPPLYRO',
          returnReason: 'Customer requested return after delivery',
          requestedAt: '2026-12-11T09:15:00.000Z',
        },
      },
      {
        id: 'list-returns',
        category: 'memos-returns',
        method: 'GET',
        path: '/returns',
        title: 'List Return Requests & Outcomes',
        summary: 'Retrieve all return requests, assigned return courier, transit status, and final warehouse QC disposition (RESTOCKED vs UNSELLABLE).',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          returns: [
            {
              id: 'ord_example_001',
              externalOrderId: 'WEB-2026-1042',
              returnStatus: 'RESTOCKED',
              source: 'SUPPLYRO',
              returnCourier: 'STEADFAST',
              returnTrackingCode: 'SF-8839201',
              courierStatus: 'Restocked to Warehouse',
              restockedBin: 'A-01-01',
              restockedQty: 1,
              unsellableQty: 0,
              returnedAt: '2026-12-11T11:20:00.000Z',
            },
          ],
        },
      },
      {
        id: 'return-stats',
        category: 'memos-returns',
        method: 'GET',
        path: '/returns/stats',
        title: 'Return Rate & Recovery Stats',
        summary: 'Get aggregate RTO counts, undamaged restock rate, and quarantine metrics for your store.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          totalReturns: 18,
          restockedUnits: 16,
          damagedQuarantined: 2,
          recoveryRatePercent: 88.9,
        },
      },
    ],
  },
  {
    id: 'billing',
    title: 'Balance, Earnings & Payouts API',
    description:
      'Check your live COD wallet balance, pending return-window holds, claim matured earnings, and request withdrawals programmatically.',
    endpoints: [
      {
        id: 'get-earnings',
        category: 'billing',
        method: 'GET',
        path: '/billing/earnings',
        title: 'Check Balance & COD Earnings',
        summary:
          'Returns your real-time withdrawable balance, ready-to-claim earnings, pending return-window holds, 3PL fee breakdown, and payout history.',
        auth: 'JWT_OR_API_KEY',
        badge: 'Balance',
        params: [
          { name: 'period', in: 'query', type: 'enum', required: false, description: 'Chart timeframe: THIS_MONTH, LAST_30_DAYS, LAST_6_MONTHS, ALL_TIME.', example: 'THIS_MONTH' },
        ],
        responseExample: {
          summary: {
            availableBalance: 48200,
            readyToClaim: 12450,
            withdrawableTotal: 60650,
            pendingEarnings: 18900,
            totalPaidOut: 315000,
            completedOrdersCount: 284,
            nextScheduledPayoutDate: '2026-12-05',
          },
        },
      },
      {
        id: 'claim-earnings',
        category: 'billing',
        method: 'POST',
        path: '/billing/earnings/claim',
        title: 'Claim Ready Earnings to Wallet',
        summary:
          'Move matured (post-return-window) order earnings from READY_TO_CLAIM into your withdrawable wallet balance. Requires a Bearer JWT session (not permitted via storefront API keys).',
        auth: 'JWT',
        badge: 'JWT Only',
        requestBody: {
          claimAll: true,
        },
        responseExample: {
          claimedCount: 9,
          claimedAmount: 12450,
          newAvailableBalance: 60650,
        },
      },
      {
        id: 'create-payout',
        category: 'billing',
        method: 'POST',
        path: '/billing/payout-requests',
        title: 'Request Payout Withdrawal',
        summary:
          'Submit a withdrawal request to your verified bKash, Nagad, Rocket, or Bank account. Strictly requires a Bearer JWT session — storefront API keys cannot initiate withdrawals.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'amount', in: 'body', type: 'number', required: true, description: 'Withdrawal amount in BDT (must be <= availableBalance).', example: '25000' },
          { name: 'method', in: 'body', type: 'enum', required: true, description: 'BKASH, NAGAD, ROCKET, or BANK_TRANSFER.', example: 'BKASH' },
          { name: 'provider', in: 'body', type: 'string', required: true, description: 'Provider or bank name.', example: 'bKash Merchant' },
          { name: 'accountNumber', in: 'body', type: 'string', required: true, description: 'Wallet number or bank account number.', example: '017XXXXXXXX' },
          { name: 'accountHolder', in: 'body', type: 'string', required: false, description: 'Account holder name.', example: 'Store Owner' },
        ],
        requestBody: {
          amount: 25000,
          method: 'BKASH',
          provider: 'bKash Merchant',
          accountNumber: '017XXXXXXXX',
          accountHolder: 'Store Owner',
          remarks: 'Weekly COD withdrawal',
        },
        responseExample: {
          id: 'pay_7721',
          requestCode: 'PAY-2026-0412',
          amount: 25000,
          method: 'BKASH',
          status: 'PENDING',
          requestedAt: '2026-11-30T18:00:00.000Z',
        },
      },
      {
        id: 'list-payouts',
        category: 'billing',
        method: 'GET',
        path: '/billing/payout-requests',
        title: 'List Payouts & Digital Proof Receipts',
        summary:
          'Fetch your payout withdrawal history including status, TrxID, and downloadable digital payment receipt URLs.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'status', in: 'query', type: 'enum', required: false, description: 'PENDING, ACCEPTED, PAID, REJECTED, or CANCELLED.', example: 'PAID' },
          { name: 'method', in: 'query', type: 'enum', required: false, description: 'BKASH, NAGAD, ROCKET, or BANK_TRANSFER.', example: 'BKASH' },
        ],
        responseExample: {
          payoutRequests: [
            {
              id: 'pay_7721',
              requestCode: 'PAY-2026-0412',
              amount: 25000,
              method: 'BKASH',
              status: 'PAID',
              trxId: 'BKS9A8F210X',
              proofDocumentUrl: 'https://cdn.fulfillio.online/receipts/PAY-2026-0412.png',
              paidAt: '2026-12-03T11:00:00.000Z',
            },
          ],
        },
      },
      {
        id: 'cancel-payout',
        category: 'billing',
        method: 'POST',
        path: '/billing/payout-requests/:id/cancel',
        title: 'Cancel Pending Payout Request',
        summary:
          'Cancel a PENDING payout request before admin approval and immediately restore the amount to your withdrawable wallet balance. Requires a Bearer JWT session.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Payout Request ID.', example: 'pay_7721' },
        ],
        responseExample: {
          id: 'pay_7721',
          status: 'CANCELLED',
          restoredAmount: 25000,
        },
      },
    ],
  },
  {
    id: 'integrations',
    title: 'WooCommerce & Store Sync API',
    description:
      'Dedicated API-key-protected endpoints for WooCommerce, Shopify, and custom storefront plugins.',
    endpoints: [
      {
        id: 'wc-sync-product',
        category: 'integrations',
        method: 'POST',
        path: '/integrations/woocommerce/products',
        title: 'Sync Storefront Product',
        summary:
          'Upsert a product from WooCommerce or custom CMS into Fulfillio using your X-Fulfillio-Api-Key.',
        auth: 'API_KEY',
        requestBody: {
          externalId: 'wc_prod_512',
          title: 'Classic Leather Wallet',
          sku: 'WALLET-BLK-01',
          price: 890,
          barcode: '8941234567890',
        },
        responseExample: {
          success: true,
          productId: 'prod_9012',
          sku: 'WALLET-BLK-01',
          syncedAt: '2026-11-30T18:10:00.000Z',
        },
      },
      {
        id: 'wc-order-webhook',
        category: 'integrations',
        method: 'POST',
        path: '/integrations/woocommerce/orders',
        title: 'Ingest WooCommerce Order Webhook',
        summary:
          'Point your WooCommerce "Order Created" webhook directly here with X-Fulfillio-Api-Key to automatically attribute memoCode and queue packing.',
        auth: 'API_KEY',
        requestBody: {
          id: 'WC-9045',
          memoCode: 'MEMO-DEFAULT',
          billing: {
            first_name: 'Rafi',
            last_name: 'Islam',
            phone: '01755667788',
            address_1: 'Mirpur 10, Dhaka',
          },
          total: '1250',
          line_items: [{ sku: 'WALLET-BLK-01', quantity: 1, price: 890 }],
        },
        responseExample: {
          success: true,
          orderNumber: 'WC-9045',
          memoCode: 'MEMO-DEFAULT',
          status: 'ALLOCATED',
          message: 'WooCommerce order WC-9045 attributed to memo MEMO-DEFAULT and queued for packing.',
        },
      },
    ],
  },
];

export const WEBHOOK_EVENTS: WebhookEventDoc[] = [
  {
    event: 'order.dispatched',
    category: 'Orders',
    title: 'Order Dispatched to Courier',
    description: 'Fired the moment your packed parcel is booked and handed over to Steadfast, Pathao, or RedX with a live tracking code.',
    payload: {
      event: 'order.dispatched',
      timestamp: 1796045400000,
      payload: {
        orderId: 'ord_example_001',
        orderNumber: 'ORD-2026-8841',
        externalOrderId: 'WEB-2026-1042',
        status: 'DISPATCHED',
        courierProvider: 'STEADFAST',
        consignmentId: '1424107',
        trackingCode: 'SF-98451230',
        trackingUrl: 'https://fulfillio.online/track/SF-98451230',
        codAmount: 1470,
        dispatchedAt: '2026-11-30T15:00:00.000Z',
      },
    },
  },
  {
    event: 'order.delivered',
    category: 'Orders',
    title: 'Order Delivered & COD Collected',
    description: 'Fired when the courier confirms delivery. Update your website order to "Completed" and trigger customer review SMS/emails.',
    payload: {
      event: 'order.delivered',
      timestamp: 1796131800000,
      payload: {
        orderId: 'ord_example_001',
        orderNumber: 'ORD-2026-8841',
        externalOrderId: 'WEB-2026-1042',
        status: 'DELIVERED',
        courierProvider: 'STEADFAST',
        trackingCode: 'SF-98451230',
        codCollected: 1470,
        deliveryCharge: 70,
        handlingFee: 25,
        netMerchantEarning: 1375,
        deliveredAt: '2026-12-01T14:22:00.000Z',
      },
    },
  },
  {
    event: 'order.partial_delivered',
    category: 'Orders',
    title: 'Partial Delivery Completed',
    description: 'Fired when the customer accepted a subset of items and paid a reduced COD amount.',
    payload: {
      event: 'order.partial_delivered',
      timestamp: 1796132400000,
      payload: {
        orderId: 'ord_example_001',
        orderNumber: 'ORD-2026-8841',
        externalOrderId: 'WEB-2026-1042',
        status: 'PARTIAL_DELIVERED',
        originalCodAmount: 1470,
        codCollected: 750,
        returnedItemsCount: 1,
        note: 'Customer kept 1 unit and returned 1 unit due to size.',
      },
    },
  },
  {
    event: 'order.return_updated',
    category: 'Orders',
    title: 'Return Request & QC Disposition Updated',
    description:
      'Fired whenever a return request is created, assigned to a courier, moves in return transit, arrives at the Fulfillio warehouse, or finishes QC as RESTOCKED or UNSELLABLE.',
    payload: {
      event: 'order.return_updated',
      timestamp: 1796218200000,
      payload: {
        orderId: 'ord_example_001',
        externalOrderId: 'WEB-2026-1042',
        returnStatus: 'RESTOCKED',
        disposition: 'RESTOCKED',
        returnCourier: 'STEADFAST',
        returnTrackingCode: 'SF-8839201',
        courierStatus: 'Restocked to Warehouse',
        restockedBin: 'A-01-01',
        restockedQty: 2,
        unsellableQty: 0,
      },
    },
  },
  {
    event: 'order.returned',
    category: 'Orders',
    title: 'Order Returned (RTO) & Restocked',
    description: 'Fired when a cancelled/unclaimed parcel returns to the Fulfillio hub and passes QC restocking.',
    payload: {
      event: 'order.returned',
      timestamp: 1796218200000,
      payload: {
        orderId: 'ord_example_001',
        orderNumber: 'ORD-2026-8841',
        externalOrderId: 'WEB-2026-1042',
        status: 'RETURNED',
        restockedGoodQty: 2,
        damagedQuarantineQty: 0,
        reason: 'Customer phone unreachable after 3 courier attempts',
      },
    },
  },
  {
    event: 'order.packed',
    category: 'Orders',
    title: 'Order Packed & Barcode Verified',
    description: 'Fired when warehouse staff complete barcode scan verification and print your custom memo.',
    payload: {
      event: 'order.packed',
      timestamp: 1796038200000,
      payload: {
        orderId: 'ord_example_001',
        orderNumber: 'ORD-2026-8841',
        externalOrderId: 'WEB-2026-1042',
        status: 'PACKED',
        memoCode: 'MEMO-DEFAULT',
        packagingType: 'POLY_SMALL',
        verifiedItemsCount: 2,
      },
    },
  },
  {
    event: 'inventory.low_stock',
    category: 'Inventory',
    title: 'Low Warehouse Stock Alert',
    description: 'Fired when a SKU variant drops below your configured low-stock threshold so your store can mark low stock or trigger restock.',
    payload: {
      event: 'inventory.low_stock',
      timestamp: 1796050000000,
      payload: {
        productId: 'prod_881a',
        variantId: 'var_991',
        sku: 'STORE-POLO-BLK-L',
        availableStock: 4,
        threshold: 5,
        binCode: 'A-02-04',
      },
    },
  },
  {
    event: 'payout.paid',
    category: 'Billing',
    title: 'COD Payout Settled',
    description: 'Fired when Fulfillio completes your bKash/Nagad/Bank payout with a verified TrxID and digital receipt.',
    payload: {
      event: 'payout.paid',
      timestamp: 1796300000000,
      payload: {
        payoutId: 'pay_7721',
        requestCode: 'PAY-2026-0412',
        amount: 25000,
        method: 'BKASH',
        trxId: 'BKS9A8F210X',
        paidAt: '2026-12-03T11:00:00.000Z',
      },
    },
  },
  {
    event: 'ping.test_event',
    category: 'System',
    title: 'Webhook Test Ping',
    description: 'Sent when you click "Send Test Ping" inside Merchant Portal → API Keys & Webhooks.',
    payload: {
      event: 'ping.test_event',
      timestamp: 1796040000000,
      payload: {
        message: 'Test ping handshake verified by Fulfillio dispatcher',
        merchantCode: 'MC-XXXX',
      },
    },
  },
];

export const ERROR_CODES: ErrorCodeDoc[] = [
  {
    code: 200,
    name: 'OK',
    description: 'Request succeeded and returned the requested resource.',
    resolution: 'No action needed.',
  },
  {
    code: 201,
    name: 'Created',
    description: 'New order, product, restock, or payout resource was created.',
    resolution: 'Store the returned id / orderNumber for future lookups.',
  },
  {
    code: 400,
    name: 'Bad Request',
    description: 'Missing required fields (e.g. memoCode or items), invalid webhook URL, or invalid state transition.',
    resolution: 'Inspect the message field in the JSON error response and verify payload types.',
  },
  {
    code: 401,
    name: 'Unauthorized',
    description: 'Missing, invalid, or revoked X-Fulfillio-Api-Key or expired Bearer JWT token.',
    resolution: 'Verify your key in Merchant Portal → API Keys and ensure your merchant account is APPROVED.',
  },
  {
    code: 403,
    name: 'Forbidden',
    description: 'Your API key or role does not have permission to access this endpoint or another merchant resource.',
    resolution: 'Use a Bearer JWT for sensitive payout/webhook endpoints and only access your own resources.',
  },
  {
    code: 404,
    name: 'Not Found',
    description: 'The specified orderId, productId, or tracking code does not exist in your tenant scope.',
    resolution: 'Double-check the ID or tracking code format.',
  },
  {
    code: 429,
    name: 'Too Many Requests',
    description: 'API rate limit exceeded for this endpoint.',
    resolution: 'Respect the Retry-After header, use POST /api/orders/bulk for batches, and implement exponential backoff.',
  },
  {
    code: 500,
    name: 'Internal Server Error',
    description: 'Unexpected server error on Fulfillio infrastructure.',
    resolution: 'Retry with exponential backoff; contact support@fulfillio.online if persistent.',
  },
];

/**
 * Dynamically generate idiomatic, copy-ready code snippets for any endpoint
 */
export function generateEndpointSnippet(
  endpoint: ApiEndpointDoc,
  lang: CodeLang,
  baseUrl: string = DEFAULT_API_BASE_URL,
): string {
  const idExample =
    endpoint.params?.find((p) => p.in === 'path' && p.name === 'id')?.example || 'ord_example_001';
  const resolvedPath = endpoint.path
    .replace(':id', idExample)
    .replace(':orderId', 'ord_example_001')
    .replace(':phone', '01711223344')
    .replace(':code', 'SF-98451230');

  const queryParams = (endpoint.params || [])
    .filter((p) => p.in === 'query' && p.example)
    .slice(0, 2)
    .map((p) => `${p.name}=${encodeURIComponent(p.example || '')}`)
    .join('&');

  const fullUrl = `${baseUrl}${resolvedPath}${queryParams ? `?${queryParams}` : ''}`;
  const isMultipart = Boolean(endpoint.multipartFileField);
  const fileField = endpoint.multipartFileField || 'file';
  const hasBody = Boolean(endpoint.requestBody) && ['POST', 'PUT', 'PATCH'].includes(endpoint.method);
  const bodyJson = hasBody ? JSON.stringify(endpoint.requestBody, null, 2) : '';
  const isJwtOnly = endpoint.auth === 'JWT';
  const isApiKeyAuth = endpoint.auth === 'API_KEY' || endpoint.auth === 'JWT_OR_API_KEY';

  if (lang === 'curl') {
    const lines = [`curl -X ${endpoint.method} "${fullUrl}" \\`];
    if (isJwtOnly) {
      lines.push(`  -H "Authorization: Bearer your_jwt_access_token" \\`);
    } else if (isApiKeyAuth) {
      lines.push(`  -H "X-Fulfillio-Api-Key: ful_live_your_api_key_here" \\`);
    }
    if (isMultipart) {
      lines.push(`  -F "${fileField}=@/path/to/brand-logo.png"`);
      return lines.join('\n');
    }
    lines.push(`  -H "Content-Type: application/json"${hasBody ? ' \\' : ''}`);
    if (hasBody) {
      lines.push(`  -d '${bodyJson}'`);
    }
    return lines.join('\n');
  }

  if (lang === 'javascript') {
    if (isMultipart) {
      const authHeaderLine = isJwtOnly
        ? `    Authorization: \`Bearer \${process.env.FULFILLIO_JWT_TOKEN}\`,`
        : isApiKeyAuth
          ? `    'X-Fulfillio-Api-Key': process.env.FULFILLIO_API_KEY,`
          : '';
      return `const formData = new FormData();
formData.append('${fileField}', logoFileInput.files[0]);

const response = await fetch('${fullUrl}', {
  method: '${endpoint.method}',
  headers: {
${authHeaderLine}
  },
  body: formData,
});

if (!response.ok) {
  throw new Error(\`Fulfillio API Error: \${response.status}\`);
}

const data = await response.json();
console.log(data);`;
    }

    const headerLines = [
      isJwtOnly ? `    Authorization: \`Bearer \${process.env.FULFILLIO_JWT_TOKEN}\`,` : null,
      isApiKeyAuth ? `    'X-Fulfillio-Api-Key': process.env.FULFILLIO_API_KEY,` : null,
      `    'Content-Type': 'application/json',`,
    ]
      .filter(Boolean)
      .join('\n');

    return `const response = await fetch('${fullUrl}', {
  method: '${endpoint.method}',
  headers: {
${headerLines}
  },${
      hasBody
        ? `
  body: JSON.stringify(${bodyJson.replace(/\n/g, '\n  ')}),`
        : ''
    }
});

if (!response.ok) {
  throw new Error(\`Fulfillio API Error: \${response.status}\`);
}

const data = await response.json();
console.log(data);`;
  }

  if (lang === 'php') {
    if (isMultipart) {
      const phpAuthHeaders = [
        isJwtOnly ? `    'Authorization: Bearer ' . getenv('FULFILLIO_JWT_TOKEN'),` : null,
        isApiKeyAuth ? `    'X-Fulfillio-Api-Key: ' . getenv('FULFILLIO_API_KEY'),` : null,
      ]
        .filter(Boolean)
        .join('\n');
      return `<?php
$ch = curl_init('${fullUrl}');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_CUSTOMREQUEST  => '${endpoint.method}',
  CURLOPT_HTTPHEADER     => [
${phpAuthHeaders}
  ],
  CURLOPT_POSTFIELDS     => [
    '${fileField}' => new CURLFile('/path/to/brand-logo.png', 'image/png', 'brand-logo.png'),
  ],
  CURLOPT_TIMEOUT        => 15,
]);

$response = curl_exec($ch);
curl_close($ch);

$data = json_decode($response, true);
print_r($data);`;
    }

    const headerArr = [
      isJwtOnly ? `    'Authorization: Bearer ' . getenv('FULFILLIO_JWT_TOKEN'),` : null,
      isApiKeyAuth ? `    'X-Fulfillio-Api-Key: ' . getenv('FULFILLIO_API_KEY'),` : null,
      `    'Content-Type: application/json',`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodySetup = hasBody
      ? `\n$payload = json_encode(${bodyJson
          .replace(/\{/g, '[')
          .replace(/\}/g, ']')
          .replace(/"([^"]+)":/g, "'$1' =>")});\n`
      : '';

    return `<?php${bodySetup}
$ch = curl_init('${fullUrl}');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_CUSTOMREQUEST  => '${endpoint.method}',
  CURLOPT_HTTPHEADER     => [
${headerArr}
  ],${hasBody ? '\n  CURLOPT_POSTFIELDS     => $payload,' : ''}
  CURLOPT_TIMEOUT        => 15,
]);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$data = json_decode($response, true);
print_r($data);`;
  }

  // Python (requests)
  if (isMultipart) {
    const pyAuthHeaders = [
      isJwtOnly ? `    "Authorization": f"Bearer {os.environ['FULFILLIO_JWT_TOKEN']}",` : null,
      isApiKeyAuth ? `    "X-Fulfillio-Api-Key": os.environ["FULFILLIO_API_KEY"],` : null,
    ]
      .filter(Boolean)
      .join('\n');
    return `import os
import requests

url = "${fullUrl}"
headers = {
${pyAuthHeaders}
}
with open("brand-logo.png", "rb") as f:
    response = requests.${endpoint.method.toLowerCase()}(
        url,
        headers=headers,
        files={"${fileField}": ("brand-logo.png", f, "image/png")},
        timeout=15,
    )
response.raise_for_status()
print(response.json())`;
  }

  const pyHeaders = [
    isJwtOnly ? `    "Authorization": f"Bearer {os.environ['FULFILLIO_JWT_TOKEN']}",` : null,
    isApiKeyAuth ? `    "X-Fulfillio-Api-Key": os.environ["FULFILLIO_API_KEY"],` : null,
    `    "Content-Type": "application/json",`,
  ]
    .filter(Boolean)
    .join('\n');

  const pyPayload = hasBody
    ? `\npayload = ${bodyJson
        .replace(/: true/g, ': True')
        .replace(/: false/g, ': False')
        .replace(/: null/g, ': None')}\n`
    : '';

  return `import os
import requests

url = "${fullUrl}"
headers = {
${pyHeaders}
}${pyPayload}
response = requests.${endpoint.method.toLowerCase()}(url, headers=headers${hasBody ? ', json=payload' : ''}, timeout=15)
response.raise_for_status()
print(response.json())`;
}

/**
 * Build a complete Postman Collection v2.1 JSON for one-click import
 */
export function buildPostmanCollection(baseUrl: string = DEFAULT_API_BASE_URL) {
  return {
    info: {
      name: 'Fulfillio 3PL WMS & Fulfillment API v1',
      description:
        'Official Fulfillio Merchant REST API & Webhooks Collection. Set baseUrl, apiKey, and jwtToken in Collection Variables.',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    variable: [
      { key: 'baseUrl', value: baseUrl, type: 'string' },
      { key: 'apiKey', value: 'ful_live_your_api_key_here', type: 'string' },
      { key: 'jwtToken', value: 'your_bearer_jwt_here', type: 'string' },
      { key: 'refreshToken', value: 'your_refresh_token_here', type: 'string' },
    ],
    item: API_CATEGORIES.map((category) => ({
      name: category.title,
      description: category.description,
      item: category.endpoints.map((ep) => {
        const idExample =
          ep.params?.find((p) => p.in === 'path' && p.name === 'id')?.example || 'ord_example_001';
        const resolvedPath = ep.path
          .replace(':id', idExample)
          .replace(':orderId', 'ord_example_001')
          .replace(':phone', '01711223344')
          .replace(':code', 'SF-98451230');
        const isMultipart = Boolean(ep.multipartFileField);
        const hasBody = Boolean(ep.requestBody) && ['POST', 'PUT', 'PATCH'].includes(ep.method);
        const headers: Array<{ key: string; value: string }> = isMultipart
          ? []
          : [{ key: 'Content-Type', value: 'application/json' }];
        if (ep.auth === 'JWT') {
          headers.unshift({ key: 'Authorization', value: 'Bearer {{jwtToken}}' });
        } else if (ep.auth === 'API_KEY' || ep.auth === 'JWT_OR_API_KEY') {
          headers.unshift({ key: 'X-Fulfillio-Api-Key', value: '{{apiKey}}' });
        }
        return {
          name: ep.title,
          request: {
            method: ep.method,
            header: headers,
            url: {
              raw: `{{baseUrl}}${resolvedPath}`,
              host: ['{{baseUrl}}'],
              path: resolvedPath.replace(/^\//, '').split('/'),
            },
            ...(isMultipart
              ? {
                  body: {
                    mode: 'formdata',
                    formdata: [
                      {
                        key: ep.multipartFileField || 'file',
                        type: 'file',
                        src: '',
                      },
                    ],
                  },
                }
              : hasBody
                ? {
                    body: {
                      mode: 'raw',
                      raw: JSON.stringify(ep.requestBody, null, 2),
                      options: { raw: { language: 'json' } },
                    },
                  }
                : {}),
            description: ep.summary,
          },
        };
      }),
    })),
  };
}
