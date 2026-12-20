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
    description:
      'Order received or reverted prior to courier handover. No warehouse stock is currently reserved, any voided pre-handover courier booking is cleared, and stale courier delivery webhooks cannot advance PENDING orders.',
  },
  {
    status: 'ON_HOLD_STOCK',
    label: 'On Hold (Stock)',
    tone: 'amber',
    description:
      'Insufficient warehouse stock for one or more SKU variants (allowBackorder). Zero stock is reserved; awaiting restock or allocation.',
  },
  {
    status: 'ON_HOLD_FRAUD',
    label: 'On Hold (Fraud Shield)',
    tone: 'rose',
    description:
      'Flagged by BD Courier Fraud Shield (delivery success ratio < 50% with prior parcel history). Stock is reserved pending merchant confirmation or cancellation.',
  },
  {
    status: 'ALLOCATED',
    label: 'Allocated',
    tone: 'indigo',
    description:
      'Warehouse stock atomically reserved (SELECT ... FOR UPDATE). Ready for wave picking or courier-first consignment booking.',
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
    description:
      'Every item barcode-verified, 4x6 thermal memo printed (plus separate inside-parcel customer note card if personalNote is set), and parcel sealed.',
  },
  {
    status: 'DISPATCHED',
    label: 'Dispatched',
    tone: 'orange',
    description:
      'Handed over to courier (Steadfast, Pathao, RedX, Paperfly, or Custom) with live tracking code. Post-handover orders cannot be cancelled or reverted to PENDING.',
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
    description:
      'Parcel returned by courier. Warehouse inspects units via the Returns & QC workflow (RESTOCKED, PARTIAL_RESTOCKED, or UNSELLABLE).',
  },
  {
    status: 'CANCELLED',
    label: 'Cancelled',
    tone: 'slate',
    description:
      'Order cancelled before courier handover (any pre-handover courier booking is voided). Unreserved orders (PENDING / ON_HOLD_STOCK) mark isRestocked=true immediately; reserved-stock orders enter Pending Warehouse Restock (isRestocked=false) until staff restock, or use POST /orders/:id/pending to release stock immediately while keeping the order open.',
  },
];

export const API_CATEGORIES: ApiCategoryDoc[] = [
  {
    id: 'auth-account',
    title: 'Auth & Merchant Account API',
    description:
      'Authenticate via JWT or fail-closed API keys, manage up to 10 named production API keys, configure outbound webhooks with secret rotation and delivery logs, and fetch live merchant store KPIs.',
    endpoints: [
      {
        id: 'auth-login',
        category: 'auth-account',
        method: 'POST',
        path: '/auth/login',
        title: 'Merchant Login (Get Bearer JWT)',
        summary:
          'Authenticate with your merchant email (or staff code) and password to receive a short-lived Bearer JWT access token and a rotatable refresh token (required for managing API keys, configuring webhooks, or requesting payouts). Only APPROVED merchant accounts may sign in.',
        auth: 'PUBLIC',
        params: [
          { name: 'email', in: 'body', type: 'string', required: true, description: 'Registered merchant email address or staff code.', example: 'merchant@example.com' },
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
            name: 'Example Store Owner',
            email: 'merchant@example.com',
            role: 'MERCHANT',
            isActive: true,
            merchantId: 'mrc_example_001',
            merchantCode: 'MC-XXXX',
            businessName: 'Example Store',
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
            name: 'Example Store Owner',
            email: 'merchant@example.com',
            role: 'MERCHANT',
            isActive: true,
            merchantId: 'mrc_example_001',
            merchantCode: 'MC-XXXX',
            businessName: 'Example Store',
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
          name: 'Example Store Owner',
          email: 'merchant@example.com',
          role: 'MERCHANT',
          merchantId: 'mrc_example_001',
          merchantCode: 'MC-XXXX',
        },
      },
      {
        id: 'list-api-keys',
        category: 'auth-account',
        method: 'GET',
        path: '/auth/api-keys',
        title: 'List Named Production API Keys',
        summary:
          'List all named storefront API keys for your merchant account with masked previews, status (ACTIVE, REVOKED, EXPIRED), expiry, and last-used timestamps.',
        auth: 'JWT',
        badge: 'JWT Only',
        responseExample: {
          items: [
            {
              id: 'key_example_001',
              name: 'Production Storefront',
              keyPrefix: 'ful_live_9a2c',
              keyLast4: '7f1b',
              maskedKey: 'ful_live_9a2c••••••••7f1b',
              status: 'ACTIVE',
              isActive: true,
              expiresAt: '2027-03-15T18:00:00.000Z',
              lastUsedAt: '2026-12-15T10:15:00.000Z',
              revokedAt: null,
              createdAt: '2026-12-10T03:36:00.000Z',
              updatedAt: '2026-12-10T03:36:00.000Z',
            },
          ],
          activeCount: 1,
          maxActiveKeys: 10,
          legacyKeyActive: false,
        },
      },
      {
        id: 'generate-api-key',
        category: 'auth-account',
        method: 'POST',
        path: '/auth/api-keys',
        title: 'Create Named Production API Key',
        summary:
          'Issue a new named X-Fulfillio-Api-Key for your store (up to 10 active keys per merchant). Requires a Bearer JWT session. The key is stored hashed for fast lookup and AES-256-GCM encrypted so you can also reveal or rotate it later from the Merchant Portal.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'name', in: 'body', type: 'string', required: false, description: 'Human-readable key label (max 80 chars, defaults to "Production Key #N").', example: 'WooCommerce Live Store' },
          { name: 'expiresInDays', in: 'body', type: '30 | 90 | 365 | null', required: false, description: 'Optional key expiry in days (30, 90, or 365). Omit or pass null for non-expiring.', example: '90' },
        ],
        requestBody: {
          name: 'WooCommerce Live Store',
          expiresInDays: 90,
        },
        responseExample: {
          id: 'key_example_001',
          name: 'WooCommerce Live Store',
          keyPrefix: 'ful_live_9a2c',
          keyLast4: '7f1b',
          maskedKey: 'ful_live_9a2c••••••••7f1b',
          status: 'ACTIVE',
          isActive: true,
          expiresAt: '2027-03-15T18:00:00.000Z',
          lastUsedAt: null,
          revokedAt: null,
          createdAt: '2026-12-15T15:00:00.000Z',
          updatedAt: '2026-12-15T15:00:00.000Z',
          apiKey: 'ful_live_your_generated_api_key_here',
          prefix: 'ful_live_9a2c',
          note: 'Key saved securely (AES-256-GCM encrypted). You can reveal or rotate it anytime from the Merchant Portal.',
        },
        notes: [
          'Fail-closed tenant scoping: when X-Fulfillio-Api-Key (or alias X-Api-Key) is supplied, it always takes precedence over any Bearer JWT header and fails with 401 Unauthorized if invalid, expired, or revoked.',
        ],
      },
      {
        id: 'reveal-api-key',
        category: 'auth-account',
        method: 'GET',
        path: '/auth/api-keys/:id/reveal',
        title: 'Reveal Active Named API Key Secret',
        summary:
          'Decrypt and return the plaintext X-Fulfillio-Api-Key for an active (non-revoked) named API key. Requires a Bearer JWT session.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Named API key ID.', example: 'key_example_001' },
        ],
        responseExample: {
          id: 'key_example_001',
          name: 'WooCommerce Live Store',
          apiKey: 'ful_live_your_generated_api_key_here',
          maskedKey: 'ful_live_9a2c••••••••7f1b',
          status: 'ACTIVE',
        },
      },
      {
        id: 'rotate-api-key',
        category: 'auth-account',
        method: 'POST',
        path: '/auth/api-keys/:id/rotate',
        title: 'Rotate Named API Key Secret',
        summary:
          'Generate a new secret for an existing named API key while preserving its ID and name. Immediately invalidates the previous key hash across Redis caches.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Named API key ID to rotate.', example: 'key_example_001' },
        ],
        responseExample: {
          id: 'key_example_001',
          name: 'WooCommerce Live Store',
          keyPrefix: 'ful_live_4e8d',
          keyLast4: 'c209',
          maskedKey: 'ful_live_4e8d••••••••c209',
          status: 'ACTIVE',
          isActive: true,
          apiKey: 'ful_live_new_rotated_api_key_here',
          prefix: 'ful_live_4e8d',
        },
      },
      {
        id: 'revoke-api-key',
        category: 'auth-account',
        method: 'PATCH',
        path: '/auth/api-keys/:id/revoke',
        title: 'Revoke Named API Key',
        summary:
          'Immediately deactivate an API key so storefront requests using it fail with 401 Unauthorized, while keeping its audit record.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Named API key ID to revoke.', example: 'key_example_001' },
        ],
        responseExample: {
          id: 'key_example_001',
          name: 'WooCommerce Live Store',
          maskedKey: 'ful_live_4e8d••••••••c209',
          status: 'REVOKED',
          isActive: false,
          revokedAt: '2026-12-15T15:10:00.000Z',
        },
      },
      {
        id: 'delete-api-key',
        category: 'auth-account',
        method: 'DELETE',
        path: '/auth/api-keys/:id',
        title: 'Delete Named API Key',
        summary:
          'Permanently delete a named API key record from your merchant account and evict its Redis cache entry.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Named API key ID to delete.', example: 'key_example_001' },
        ],
        responseExample: {
          deleted: true,
          id: 'key_example_001',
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
          storeName: 'Example Store',
          status: 'APPROVED',
          verified: true,
          kycStatus: 'VERIFIED',
          payoutStatus: 'VERIFIED',
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
          baseHandlingFee: 25,
          monthlyStorageFee: 0,
        },
      },
      {
        id: 'merchant-dashboard',
        category: 'auth-account',
        method: 'GET',
        path: '/merchants/dashboard',
        title: 'Get Live Store KPI Summary',
        summary:
          'Retrieve live order counts, pending order count, total products, inbound ASN shipment count, and configured memo templates for your store.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          totalOrders: 1284,
          pendingOrders: 19,
          totalProducts: 62,
          inboundShipments: 14,
          memoTemplates: [
            {
              id: 'memo_1',
              memoCode: 'MEMO-DEFAULT',
              name: 'Standard 4x6 Thermal',
              isDefault: true,
              updatedAt: '2026-12-10T03:00:00.000Z',
            },
          ],
        },
      },
      {
        id: 'get-webhook-config',
        category: 'auth-account',
        method: 'GET',
        path: '/merchants/webhooks',
        title: 'Get Outbound Webhook Configuration',
        summary:
          'Fetch your registered outbound webhook URL and a masked preview of your HMAC-SHA256 signing secret (never returns the plaintext secret).',
        auth: 'JWT',
        badge: 'JWT Only',
        responseExample: {
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
          hasWebhookSecret: true,
          webhookSecretMasked: 'whsec_9a2c••••••••7f1b',
        },
      },
      {
        id: 'configure-webhook',
        category: 'auth-account',
        method: 'POST',
        path: '/merchants/webhooks',
        title: 'Configure Outbound Webhook URL',
        summary:
          'Register or update the public HTTPS endpoint where Fulfillio dispatches HMAC-SHA256 signed events. Requires a Bearer JWT session; SSRF protection blocks private/internal IPs and non-HTTPS endpoints.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'webhookUrl', in: 'body', type: 'string (Public HTTPS URL)', required: true, description: 'Publicly reachable HTTPS endpoint on your website.', example: 'https://myshop.example.com/webhooks/fulfillio' },
          { name: 'rotateSecret', in: 'body', type: 'boolean', required: false, description: 'Set true to generate a fresh HMAC signing secret alongside updating the URL.', example: 'false' },
        ],
        requestBody: {
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
          rotateSecret: false,
        },
        responseExample: {
          success: true,
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
          webhookSecret: 'whsec_your_generated_signing_secret',
          webhookSecretMasked: 'whsec_your••••••••cret',
          hasWebhookSecret: true,
          secretRotated: true,
          note: 'Save this secret to verify X-Fulfillio-Signature headers on incoming webhook notifications.',
        },
      },
      {
        id: 'reveal-webhook-secret',
        category: 'auth-account',
        method: 'GET',
        path: '/merchants/webhooks/secret',
        title: 'Reveal Webhook Signing Secret',
        summary:
          'Decrypt and reveal your plaintext HMAC-SHA256 webhook signing secret (whsec_...) for configuring your server verification handler.',
        auth: 'JWT',
        badge: 'JWT Only',
        responseExample: {
          webhookSecret: 'whsec_your_generated_signing_secret',
          webhookSecretMasked: 'whsec_your••••••••cret',
        },
      },
      {
        id: 'rotate-webhook-secret',
        category: 'auth-account',
        method: 'POST',
        path: '/merchants/webhooks/rotate-secret',
        title: 'Rotate Webhook Signing Secret',
        summary:
          'Generate a new encrypted whsec_... HMAC signing secret and immediately invalidate cached API key merchant metadata.',
        auth: 'JWT',
        badge: 'JWT Only',
        responseExample: {
          success: true,
          webhookUrl: 'https://myshop.example.com/webhooks/fulfillio',
          webhookSecret: 'whsec_new_rotated_signing_secret',
          webhookSecretMasked: 'whsec_new_••••••••cret',
          hasWebhookSecret: true,
        },
      },
      {
        id: 'list-webhook-logs',
        category: 'auth-account',
        method: 'GET',
        path: '/merchants/webhooks/logs',
        title: 'List Outbound Webhook Delivery Logs',
        summary:
          'Inspect recent outbound webhook delivery attempts, HTTP status codes, response previews, failure reasons, and retry timestamps.',
        auth: 'JWT',
        badge: 'JWT Only',
        params: [
          { name: 'limit', in: 'query', type: 'number', required: false, description: 'Number of recent logs to return (1–100, default: 25).', example: '25' },
        ],
        responseExample: {
          logs: [
            {
              id: 'whlog_001',
              event: 'order.dispatched',
              endpointUrl: 'https://myshop.example.com/webhooks/fulfillio',
              attempts: 1,
              statusCode: 200,
              responseBody: '{"received":true}',
              isSuccess: true,
              failedReason: null,
              nextRetryAt: null,
              createdAt: '2026-12-15T14:22:00.000Z',
            },
          ],
        },
        notes: [
          'This endpoint returns a JSON array of WebhookDeliveryLog objects directly (the preview above shows the item shape).',
        ],
      },
      {
        id: 'test-webhook-ping',
        category: 'auth-account',
        method: 'POST',
        path: '/merchants/webhooks/test',
        title: 'Send Signed Webhook Test Ping',
        summary:
          'Immediately send a live HMAC-SHA256 signed ping.test_event POST request to your configured webhookUrl and record the result in webhook delivery logs.',
        auth: 'JWT',
        badge: 'JWT Only',
        responseExample: {
          success: true,
          deliveryLog: {
            id: 'whlog_002',
            event: 'ping.test_event',
            endpointUrl: 'https://myshop.example.com/webhooks/fulfillio',
            attempts: 1,
            statusCode: 200,
            responseBody: '{"received":true}',
            isSuccess: true,
            failedReason: null,
            nextRetryAt: null,
            createdAt: '2026-12-15T14:30:00.000Z',
          },
        },
      },
    ],
  },
  {
    id: 'orders',
    title: 'Orders API',
    description:
      'Submit single or bulk orders from your website, check live status (enriched with memoBranding), revert pre-handover orders to PENDING, cancel pre-handover orders, and run BD Courier Fraud Shield checks before shipping.',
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
          { name: 'city', in: 'body', type: 'string', required: false, description: 'Delivery city/district (defaults to Dhaka).', example: 'Dhaka' },
          { name: 'memoCode', in: 'body', type: 'string', required: true, description: 'Your custom invoice/memo template code (e.g. MEMO-DEFAULT).', example: 'MEMO-DEFAULT' },
          { name: 'externalOrderId', in: 'body', type: 'string', required: false, description: 'Your website invoice or order reference ID for idempotency & reconciliation.', example: 'WEB-2026-1042' },
          { name: 'idempotencyKey', in: 'body', type: 'string', required: false, description: 'Optional deduplication key (max 160 chars; Idempotency-Key HTTP header is also supported) to safely retry requests without creating duplicate orders.', example: 'idem_web_2026_1042' },
          { name: 'personalNote', in: 'body', type: 'string', required: false, description: 'Optional personal/gift message for the customer (max 1000 chars). Printed on a separate inside-parcel note card (with store logo if configured) — NOT shown on the invoice or sent to the courier.', example: 'Happy Birthday! Hope you love this gift.' },
          { name: 'courierNote', in: 'body', type: 'string', required: false, description: 'Optional delivery instruction for the rider/courier (max 500 chars). Printed on the invoice/memo and forwarded to Steadfast, Pathao, or RedX.', example: 'Call before delivery; deliver after 4 PM' },
          { name: 'notes', in: 'body', type: 'string', required: false, description: 'Legacy general order note (max 1000 chars). Prefer personalNote and courierNote for explicit routing.', example: 'Fragile item' },
          { name: 'courierProvider', in: 'body', type: 'enum', required: false, description: 'Preferred courier: STEADFAST, PATHAO, REDX, PAPERFLY, or CUSTOM.', example: 'STEADFAST' },
          { name: 'codAmount', in: 'body', type: 'number', required: false, description: 'Cash-on-Delivery amount in BDT (৳) to collect from customer. Computed from items + deliveryFee - discount - advancePayment when items carry prices.', example: '1470' },
          { name: 'deliveryFee', in: 'body', type: 'number', required: false, description: 'Delivery charge included in customer invoice.', example: '70' },
          { name: 'discount', in: 'body', type: 'number', required: false, description: 'Order discount in BDT.', example: '100' },
          { name: 'advancePayment', in: 'body', type: 'number', required: false, description: 'Prepaid / partial advance paid by customer via bKash/SSLCommerz.', example: '200' },
          { name: 'advancePaymentMethod', in: 'body', type: 'string', required: false, description: 'Payment channel used for advance payment (e.g. BKASH, NAGAD, SSLCOMMERZ).', example: 'BKASH' },
          { name: 'advanceTrxId', in: 'body', type: 'string', required: false, description: 'Transaction ID for the customer advance payment.', example: 'BKS9X21K88' },
          { name: 'paymentMethod', in: 'body', type: 'string', required: false, description: 'Payment method label (COD, BKASH, SSLCOMMERZ, CARD).', example: 'COD' },
          { name: 'allowBackorder', in: 'body', type: 'boolean', required: false, description: 'Allow order creation even if stock is currently insufficient (places order in ON_HOLD_STOCK).', example: 'false' },
          { name: 'items', in: 'body', type: 'array', required: true, description: 'Line items array. Each item supports sku, variantId, productId, title/productTitle, variantLabel/variant, color, size, quantity (>= 1), and optional unitPrice.', example: '[{ "sku": "STORE-POLO-BLK-L", "quantity": 2, "unitPrice": 750 }]' },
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
          merchantId: 'mrc_example_001',
          externalOrderId: 'WEB-2026-1042',
          status: 'ALLOCATED',
          memoCode: 'MEMO-DEFAULT',
          personalNote: 'Happy Birthday Tanvir! Wishing you all the best.',
          courierNote: 'Call before delivery; deliver after 4 PM',
          courierProvider: 'STEADFAST',
          customerName: 'Tanvir Ahmed',
          customerPhone: '01711223344',
          customerAddress: 'House 14, Road 7, Dhanmondi, Dhaka',
          city: 'Dhaka',
          customerRiskScore: 92,
          customerRiskLevel: 'SAFE',
          subtotal: 1500,
          deliveryFee: 70,
          discount: 100,
          advancePayment: 0,
          codAmount: 1470,
          totalAmount: 1470,
          paymentMethod: 'COD',
          paymentStatus: 'Unpaid',
          fraudReport: {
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
          createdAt: '2026-12-15T15:30:00.000Z',
        },
        errorExample: {
          statusCode: 400,
          message: 'Order must have a valid custom memo template (memoCode is required).',
          error: 'Bad Request',
        },
        notes: [
          'If the customer phone has prior parcel history with a fraud success ratio below 50%, the order is placed in ON_HOLD_FRAUD so you can call and confirm before dispatch. First-time buyers with 0 prior parcels default to SAFE (100%).',
          'Stock is atomically reserved upon creation; if any SKU lacks stock and allowBackorder is enabled (default true), status becomes ON_HOLD_STOCK.',
          'personalNote prints separately on an inside-parcel customer note card at the packing station, whereas courierNote prints on the invoice/memo and is forwarded to the courier portal.',
          'In the courier-first packing flow, warehouse staff may book a courier consignment prior to packing/handover; merchants can still cancel or revert to PENDING until the parcel is physically DISPATCHED.',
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
          totalSubmitted: 2,
          succeeded: 2,
          failed: 0,
          results: [
            { success: true, customerName: 'Nusrat Jahan', orderId: 'ord_a1b2...' },
            { success: true, customerName: 'Mahmudul Hasan', orderId: 'ord_c3d4...' },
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
          'Retrieve paginated orders for your store (enriched with resolved memoBranding) with filters for status, courier, date range, and free-text search (ID, externalOrderId, phone, tracking code, memoCode, SKU, or customer name).',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'status', in: 'query', type: 'OrderStatus', required: false, description: 'Filter by lifecycle status (e.g. ALLOCATED, DISPATCHED, DELIVERED).', example: 'DISPATCHED' },
          { name: 'search', in: 'query', type: 'string', required: false, description: 'Search by order ID, externalOrderId, customer name, phone, tracking code, memoCode, or SKU.', example: '01711223344' },
          { name: 'courier', in: 'query', type: 'string', required: false, description: 'Filter by courier provider (STEADFAST, PATHAO, REDX, PAPERFLY, CUSTOM, or UNASSIGNED).', example: 'STEADFAST' },
          { name: 'dateFrom', in: 'query', type: 'ISO-8601', required: false, description: 'Start date filter (YYYY-MM-DD).', example: '2026-12-01' },
          { name: 'dateTo', in: 'query', type: 'ISO-8601', required: false, description: 'End date filter (YYYY-MM-DD).', example: '2026-12-31' },
          { name: 'page', in: 'query', type: 'number', required: false, description: 'Page number (default: 1).', example: '1' },
          { name: 'limit', in: 'query', type: 'number', required: false, description: 'Items per page (1–500, default: 50).', example: '20' },
        ],
        responseExample: {
          items: [
            {
              id: 'ord_91f8c2a0',
              externalOrderId: 'WEB-2026-1042',
              status: 'DISPATCHED',
              memoCode: 'MEMO-DEFAULT',
              memoBranding: {
                resellerName: 'Example Store',
                phone: '01700000000',
                email: 'orders@examplestore.com',
                address: 'Dhanmondi, Dhaka',
                logoUrl: 'https://cdn.example.com/brand-logo.png',
                note: 'Thank you for shopping! Exchange within 7 days with invoice.',
              },
              customerName: 'Tanvir Ahmed',
              customerPhone: '01711223344',
              personalNote: 'Happy Birthday Tanvir! Wishing you all the best.',
              courierNote: 'Call before delivery; deliver after 4 PM',
              courierProvider: 'STEADFAST',
              consignmentId: '1424107',
              trackingCode: 'SF-98451230',
              codAmount: 1470,
              createdAt: '2026-12-15T15:30:00.000Z',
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
          'Fetch full order metadata, line items, barcode verification status, resolved memoBranding, courier consignment info, and fulfillment timeline.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID or externalOrderId.', example: 'ord_91f8c2a0' },
        ],
        responseExample: {
          id: 'ord_91f8c2a0',
          externalOrderId: 'WEB-2026-1042',
          status: 'PACKED',
          memoCode: 'MEMO-DEFAULT',
          memoBranding: {
            resellerName: 'Example Store',
            phone: '01700000000',
            email: 'orders@examplestore.com',
            address: 'Dhanmondi, Dhaka',
            logoUrl: 'https://cdn.example.com/brand-logo.png',
            note: 'Thank you for shopping! Exchange within 7 days with invoice.',
          },
          personalNote: 'Happy Birthday Tanvir! Wishing you all the best.',
          courierNote: 'Call before delivery; deliver after 4 PM',
          courierProvider: 'STEADFAST',
          consignmentId: '1424107',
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
              productTitle: 'Premium Cotton Polo',
              variantLabel: 'Black / L',
              quantity: 2,
              unitPrice: 750,
              isVerifiedAtPacking: true,
            },
          ],
        },
      },
      {
        id: 'revert-order-to-pending',
        category: 'orders',
        method: 'POST',
        path: '/orders/:id/pending',
        title: 'Revert Pre-Handover Order to Pending',
        summary:
          'Revert any pre-handover order (ALLOCATED, PICKING, PACKED, ON_HOLD_STOCK, ON_HOLD_FRAUD, or a booked PENDING order) back to PENDING. Releases reserved stock when reverting from reserved statuses, clears picking/packing print locks, and voids any active pre-handover courier booking.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID or externalOrderId.', example: 'ord_91f8c2a0' },
          { name: 'reason', in: 'body', type: 'string', required: false, description: 'Optional reason recorded on the order timeline and staff activity log (max 500 chars).', example: 'Customer asked to delay shipment and edit address' },
        ],
        requestBody: {
          reason: 'Customer requested address change before courier handover',
        },
        responseExample: {
          id: 'ord_91f8c2a0',
          externalOrderId: 'WEB-2026-1042',
          status: 'PENDING',
          consignmentId: null,
          trackingCode: null,
          courierTrackingLink: null,
          courierDeliveryStatus: null,
          isMemoPrinted: false,
          memoPrintedAt: null,
          stockReleased: true,
          clearedCourierBooking: {
            provider: 'STEADFAST',
            consignmentId: '1424107',
            trackingCode: 'SF-98451230',
          },
        },
        errorExample: {
          statusCode: 400,
          message: "Cannot revert order 'WEB-2026-1042' to PENDING: Parcel has already been handed over to courier or completed (Status: DISPATCHED).",
          error: 'Bad Request',
        },
        notes: [
          'Strictly tenant-scoped: merchants/resellers can only revert their own orders.',
          'Reserved stock is released only when reverting from reserved statuses (ALLOCATED, PICKING, PACKED, ON_HOLD_FRAUD). Orders in PENDING or ON_HOLD_STOCK have no reserved stock (stockReleased: false).',
          'Voiding a pre-handover booking sets consignmentId, trackingCode, courierTrackingLink, courierSyncedAt, and courierDeliveryStatus back to null while preserving courierProvider and clearing memo/pack locks (isMemoPrinted: false).',
          'Post-handover and terminal orders (DISPATCHED, DELIVERED, PARTIAL_DELIVERED, CANCELLED, RETURNED) are strictly rejected with 400 Bad Request.',
          'Stale courier delivery webhooks are blocked from transitioning PENDING orders back into DISPATCHED, DELIVERED, or PARTIAL_DELIVERED.',
        ],
      },
      {
        id: 'cancel-order',
        category: 'orders',
        method: 'POST',
        path: '/orders/:id/cancel',
        title: 'Cancel Pre-Handover Order',
        summary:
          'Cancel an order prior to courier handover (including orders already booked with a courier pre-handover). Voids any active pre-handover courier booking (returned in clearedCourierBooking), reverses pending earnings, and routes reserved-stock orders to Pending Warehouse Restock.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Order ID or externalOrderId to cancel.', example: 'ord_91f8c2a0' },
          { name: 'reason', in: 'body', type: 'string', required: false, description: 'Cancellation reason for audit trail (max 500 chars).', example: 'Customer requested cancellation before handover' },
        ],
        requestBody: {
          reason: 'Customer requested cancellation before courier handover',
        },
        responseExample: {
          id: 'ord_91f8c2a0',
          externalOrderId: 'WEB-2026-1042',
          status: 'CANCELLED',
          cancelReason: 'Customer requested cancellation before courier handover',
          cancelledAt: '2026-12-15T16:10:00.000Z',
          isRestocked: false,
          restockedAt: null,
          restockedBin: null,
          clearedCourierBooking: {
            provider: 'STEADFAST',
            consignmentId: '1424107',
            trackingCode: 'SF-98451230',
          },
        },
        errorExample: {
          statusCode: 400,
          message: "Cannot cancel order 'WEB-2026-1042': Parcel has already been handed over to courier or completed (Status: DISPATCHED).",
          error: 'Bad Request',
        },
        notes: [
          'Pre-handover courier bookings are voided automatically in Fulfillio (without calling the external courier cancel API): consignmentId, trackingCode, and courierTrackingLink are cleared, courierDeliveryStatus is set to "cancelled_before_handover", and previous booking details are returned in clearedCourierBooking.',
          'Restock lifecycle: unreserved orders (PENDING or ON_HOLD_STOCK) mark isRestocked: true immediately (restockedBin: "N/A (No Stock Reserved)"). Reserved-stock orders (ALLOCATED, PICKING, PACKED, ON_HOLD_FRAUD) enter Pending Warehouse Restock (isRestocked: false) until warehouse staff verify and restock units.',
          'Need to release reserved stock immediately while keeping the order open? Call POST /api/orders/:id/pending instead.',
          'Post-handover and terminal orders (DISPATCHED, DELIVERED, PARTIAL_DELIVERED, RETURNED) cannot be cancelled and return 400 Bad Request.',
        ],
      },
      {
        id: 'update-order-status',
        category: 'orders',
        method: 'PATCH',
        path: '/orders/:id/status',
        title: 'Update Order Status (Merchant Pre-Dispatch)',
        summary:
          'Transition a pre-handover order belonging to your store to CANCELLED or PENDING. Warehouse and delivery statuses (ALLOCATED, PICKING, PACKED, DISPATCHED, DELIVERED, PARTIAL_DELIVERED, RETURNED, ON_HOLD_*) and isMemoPrinted remain restricted to warehouse staff/admins.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Order ID or externalOrderId.', example: 'ord_91f8c2a0' },
          { name: 'status', in: 'body', type: 'OrderStatus', required: true, description: 'Target status. Merchants/resellers are restricted to CANCELLED or PENDING.', example: 'PENDING' },
          { name: 'notes', in: 'body', type: 'string', required: false, description: 'Optional transition note (max 500 chars).', example: 'Hold for customer confirmation' },
        ],
        requestBody: {
          status: 'PENDING',
          notes: 'Hold order while customer updates delivery address',
        },
        responseExample: {
          id: 'ord_91f8c2a0',
          externalOrderId: 'WEB-2026-1042',
          status: 'PENDING',
          consignmentId: null,
          trackingCode: null,
          isMemoPrinted: false,
          stockReleased: true,
          clearedCourierBooking: null,
        },
        errorExample: {
          statusCode: 403,
          message: 'Merchants cannot directly set warehouse or delivery statuses. Use POST /api/orders/:id/cancel to cancel or POST /api/orders/:id/pending to revert pre-handover orders to PENDING.',
          error: 'Forbidden',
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
          'riskLevel values: SAFE (>= 75% success or 0 prior parcels), MODERATE_RISK (50–74%), HIGH_RISK_FRAUD (< 50% with prior parcel history).',
          'Use this at your website checkout to require advance delivery charge for HIGH_RISK_FRAUD buyers.',
        ],
      },
    ],
  },
  {
    id: 'inventory',
    title: 'Products & Inventory API',
    description:
      'Keep your storefront stock synced in real time with Fulfillio warehouse shelves, create products with SKU variants and media galleries, backfill product/variant images anytime, and check checkout eligibility.',
    endpoints: [
      {
        id: 'list-products',
        category: 'inventory',
        method: 'GET',
        path: '/inventory/products',
        title: 'List Products & Real-Time Stock',
        summary:
          'Returns all products, SKU variants, media galleries, available warehouse quantities, reserved counts, and assigned bin codes scoped to your authenticated store.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          items: [
            {
              id: 'prod_881a',
              title: 'Premium Cotton Polo',
              baseSku: 'POLO-01',
              status: 'STOCK_STORED',
              lifecycleStatus: 'ACTIVE',
              imageUrl: 'https://cdn.example.com/polo-main.jpg',
              images: ['https://cdn.example.com/polo-main.jpg', 'https://cdn.example.com/polo-back.jpg'],
              variants: [
                {
                  id: 'var_991',
                  sku: 'MC-XXXX-POLO-01-BLK-L',
                  barcode: '8941234567890',
                  title: 'Black / L',
                  price: 750,
                  wholesalePrice: 562.5,
                  defaultBinCode: 'A-02-04',
                  imageUrl: 'https://cdn.example.com/polo-blk.jpg',
                  attributes: { color: 'Black', size: 'L' },
                  inventoryItems: [
                    { quantityAvailable: 48, quantityReserved: 4, quantityDamaged: 0 },
                  ],
                },
              ],
            },
          ],
        },
        notes: [
          'This endpoint returns a JSON array of Product objects directly (shown above wrapped for readability).',
        ],
      },
      {
        id: 'create-product',
        category: 'inventory',
        method: 'POST',
        path: '/inventory/products',
        title: 'Create Product with Variants',
        summary:
          'Register a new product catalog item, gallery images, and SKU variants directly from your website admin or ERP. Merchants may create products in DRAFT or PENDING_APPROVAL status.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'title', in: 'body', type: 'string', required: true, description: 'Product title (max 240 chars).', example: 'Premium Cotton Polo' },
          { name: 'baseSku', in: 'body', type: 'string', required: true, description: 'Unique base SKU identifier (max 120 chars).', example: 'POLO-01' },
          { name: 'description', in: 'body', type: 'string', required: false, description: 'Optional product description.' },
          { name: 'sellingPrice', in: 'body', type: 'number', required: false, description: 'Default retail selling price in BDT.', example: '750' },
          { name: 'imageUrl', in: 'body', type: 'string', required: false, description: 'Primary product image URL (https:// or raster data URI).' },
          { name: 'images', in: 'body', type: 'string[]', required: false, description: 'Gallery image URLs array.' },
          { name: 'status', in: 'body', type: 'enum', required: false, description: 'Initial status for merchants: DRAFT or PENDING_APPROVAL (default).', example: 'PENDING_APPROVAL' },
          { name: 'variants', in: 'body', type: 'array', required: true, description: 'List of variant objects (title, variantCode, price, wholesalePrice?, initialStock?, imageUrl?, attributes?).' },
        ],
        requestBody: {
          title: 'Premium Cotton Polo',
          baseSku: 'POLO-01',
          description: '220gsm combed cotton polo shirt',
          sellingPrice: 750,
          imageUrl: 'https://cdn.example.com/polo-main.jpg',
          images: ['https://cdn.example.com/polo-main.jpg', 'https://cdn.example.com/polo-back.jpg'],
          status: 'PENDING_APPROVAL',
          variants: [
            {
              title: 'Black - Large',
              variantCode: 'BLK-L',
              price: 750,
              initialStock: 50,
              imageUrl: 'https://cdn.example.com/polo-blk.jpg',
              attributes: { color: 'Black', size: 'L' },
            },
            {
              title: 'Navy - Medium',
              variantCode: 'NVY-M',
              price: 750,
              initialStock: 50,
              attributes: { color: 'Navy', size: 'M' },
            },
          ],
        },
        responseExample: {
          id: 'prod_881a',
          title: 'Premium Cotton Polo',
          baseSku: 'POLO-01',
          status: 'PENDING_APPROVAL',
          lifecycleStatus: 'PENDING_APPROVAL',
          imageUrl: 'https://cdn.example.com/polo-main.jpg',
          images: [
            'https://cdn.example.com/polo-main.jpg',
            'https://cdn.example.com/polo-back.jpg',
            'https://cdn.example.com/polo-blk.jpg',
          ],
          variants: [
            { id: 'var_991', sku: 'MC-XXXX-POLO-01-BLK-L', title: 'Black - Large', price: 750 },
            { id: 'var_992', sku: 'MC-XXXX-POLO-01-NVY-M', title: 'Navy - Medium', price: 750 },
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
          'Verify whether a product is active (non-suspended) and has enough unreserved warehouse stock before letting a customer complete checkout.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID.', example: 'prod_881a' },
          { name: 'quantity', in: 'query', type: 'number', required: false, description: 'Requested checkout quantity (default: 1).', example: '2' },
        ],
        responseExample: {
          eligible: true,
        },
        errorExample: {
          eligible: false,
          reason: 'Insufficient stock (available: 1, requested: 2)',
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
          { name: 'estimatedDeliveryDate', in: 'body', type: 'ISO-8601', required: false, description: 'Expected arrival date at Fulfillio hub.', example: '2026-12-20' },
          { name: 'notes', in: 'body', type: 'string', required: false, description: 'Challan or carrier notes.' },
        ],
        requestBody: {
          requestedQuantity: 100,
          estimatedDeliveryDate: '2026-12-20',
          notes: 'Sending 2 cartons via Sundarban Courier',
        },
        responseExample: {
          id: 'rstk_5021',
          productId: 'prod_881a',
          requestedQuantity: 100,
          status: 'REQUESTED',
          createdAt: '2026-12-15T15:45:00.000Z',
        },
      },
      {
        id: 'get-product',
        category: 'inventory',
        method: 'GET',
        path: '/inventory/products/:id',
        title: 'Get Single Product & Bin Locations',
        summary:
          'Fetch complete details for a single product including gallery images, SKU variants, available vs reserved stock, pricing, and warehouse shelf bin codes.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID.', example: 'prod_881a' },
        ],
        responseExample: {
          id: 'prod_881a',
          title: 'Premium Cotton Polo',
          baseSku: 'POLO-01',
          status: 'STOCK_STORED',
          lifecycleStatus: 'ACTIVE',
          imageUrl: 'https://cdn.example.com/polo-main.jpg',
          images: ['https://cdn.example.com/polo-main.jpg'],
          variants: [
            {
              id: 'var_991',
              sku: 'MC-XXXX-POLO-01-BLK-L',
              title: 'Black / L',
              price: 750,
              defaultBinCode: 'A-02-04',
              imageUrl: 'https://cdn.example.com/polo-blk.jpg',
              inventoryItems: [
                { quantityAvailable: 48, quantityReserved: 4, quantityDamaged: 0 },
              ],
            },
          ],
        },
      },
      {
        id: 'update-product',
        category: 'inventory',
        method: 'PATCH',
        path: '/inventory/products/:id',
        title: 'Update Draft / Pending Product Details',
        summary:
          'Edit product title, description, baseSku, images, or variants while the product is still in DRAFT or first-time PENDING_APPROVAL status (0 warehouse stock). For approved/stocked products, use PATCH /inventory/products/:id/images for media or submit a revision request.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID.', example: 'prod_881a' },
          { name: 'title', in: 'body', type: 'string', required: false, description: 'Updated product title.', example: 'Premium Cotton Polo (2026 Edition)' },
          { name: 'description', in: 'body', type: 'string', required: false, description: 'Updated product description.' },
          { name: 'status', in: 'body', type: 'enum', required: false, description: 'Merchants may set DRAFT or PENDING_APPROVAL.', example: 'PENDING_APPROVAL' },
          { name: 'variants', in: 'body', type: 'array', required: false, description: 'Updated variants array (title, price, variantCode, imageUrl, attributes).' },
        ],
        requestBody: {
          title: 'Premium Cotton Polo (2026 Edition)',
          description: 'Updated 240gsm fabric specification',
          status: 'PENDING_APPROVAL',
        },
        responseExample: {
          id: 'prod_881a',
          title: 'Premium Cotton Polo (2026 Edition)',
          status: 'PENDING_APPROVAL',
          updatedAt: '2026-12-15T18:20:00.000Z',
        },
        notes: [
          'PUT /api/inventory/products/:id is also supported with the same payload.',
          'Once a product is APPROVED or has physical stock stored, direct edits to SKUs/pricing are locked; use PATCH /api/inventory/products/:id/images for media updates.',
        ],
      },
      {
        id: 'update-product-images',
        category: 'inventory',
        method: 'PATCH',
        path: '/inventory/products/:id/images',
        title: 'Update or Backfill Product & Variant Images',
        summary:
          'Media-only endpoint to update or backfill primary imageUrl, gallery images, and per-variant images (matched by sku, variantCode, or color/size). Permitted even after a product is approved or STOCK_STORED without touching SKUs, prices, or stock.',
        auth: 'JWT_OR_API_KEY',
        badge: 'Media Backfill',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID or baseSku.', example: 'prod_881a' },
          { name: 'imageUrl', in: 'body', type: 'string', required: false, description: 'Primary product image (public https:// URL or raster data URI).' },
          { name: 'images', in: 'body', type: 'string[]', required: false, description: 'Additional gallery image URLs merged into the product gallery.' },
          { name: 'variantImages', in: 'body', type: 'array', required: false, description: 'Array of { sku?, variantCode?, color?, size?, imageUrl } to attach images to specific SKU variants.' },
        ],
        requestBody: {
          imageUrl: 'https://cdn.example.com/polo-main.jpg',
          images: [
            'https://cdn.example.com/polo-main.jpg',
            'https://cdn.example.com/polo-back.jpg',
          ],
          variantImages: [
            {
              variantCode: 'BLK-L',
              color: 'Black',
              size: 'L',
              imageUrl: 'https://cdn.example.com/polo-blk.jpg',
            },
          ],
        },
        responseExample: {
          id: 'prod_881a',
          baseSku: 'POLO-01',
          status: 'STOCK_STORED',
          imageUrl: 'https://cdn.example.com/polo-main.jpg',
          images: [
            'https://cdn.example.com/polo-main.jpg',
            'https://cdn.example.com/polo-back.jpg',
            'https://cdn.example.com/polo-blk.jpg',
          ],
          variants: [
            {
              id: 'var_991',
              sku: 'MC-XXXX-POLO-01-BLK-L',
              imageUrl: 'https://cdn.example.com/polo-blk.jpg',
            },
          ],
        },
      },
      {
        id: 'delete-product',
        category: 'inventory',
        method: 'DELETE',
        path: '/inventory/products/:id',
        title: 'Delete Unstocked Product',
        summary:
          'Permanently delete a product owned by your store. Allowed only when total warehouse stock is 0.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Product ID to delete.', example: 'prod_881a' },
        ],
        responseExample: {
          deleted: true,
          id: 'prod_881a',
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
          createdAt: '2026-12-15T18:25:00.000Z',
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
          { name: 'expectedArrivalDate', in: 'body', type: 'ISO-8601', required: false, description: 'Expected dock arrival date.', example: '2026-12-20' },
          { name: 'items', in: 'body', type: 'array', required: true, description: 'Array of { variantId, expectedQuantity, assignedBinCode? }.' },
        ],
        requestBody: {
          carrierName: 'Sundarban Courier',
          trackingReference: 'SBC-774120',
          expectedArrivalDate: '2026-12-20',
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
          expectedArrivalDate: '2026-12-20T00:00:00.000Z',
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
          items: [
            {
              id: 'asn_4410',
              asnCode: 'ASN-2026-0194',
              status: 'COMPLETED',
              carrierName: 'Sundarban Courier',
              receivedAt: '2026-12-14T11:30:00.000Z',
              items: [
                { variantId: 'var_991', expectedQuantity: 100, receivedGoodQuantity: 99, receivedDamagedQuantity: 1, assignedBinCode: 'A-02-04' },
              ],
            },
          ],
        },
        notes: [
          'This endpoint returns a JSON array of InboundShipment objects directly.',
        ],
      },
    ],
  },
  {
    id: 'tracking',
    title: 'Tracking & Shipping API',
    description:
      'Embed live parcel tracking directly on your own website, inspect courier tracking timelines, and submit courier return/recall requests.',
    endpoints: [
      {
        id: 'public-tracking',
        category: 'tracking',
        method: 'GET',
        path: '/shipping/tracking/:code',
        title: 'Public Live Parcel Tracking',
        summary:
          'Look up live warehouse & courier tracking status by tracking code or consignment ID. Safe to call directly from your storefront frontend.',
        auth: 'PUBLIC',
        badge: 'No Auth',
        params: [
          { name: 'code', in: 'path', type: 'string', required: true, description: 'Courier tracking code (e.g. SF-98451230) or consignment ID.', example: 'SF-98451230' },
        ],
        responseExample: {
          trackingCode: 'SF-98451230',
          trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
          fulfillioTrackingUrl: 'https://fulfillio.online/tracking?trackingCode=SF-98451230',
          status: 'DISPATCHED',
          courierDeliveryStatus: 'in_transit',
          courier: 'STEADFAST',
          merchant: 'Example Store',
          customerCity: 'Dhaka',
          updatedAt: '2026-12-15T17:12:00.000Z',
          timeline: [
            { status: 'COURIER_BOOKED', message: 'Booked with STEADFAST', timestamp: '2026-12-15T14:25:00.000Z' },
            { status: 'DISPATCHED', message: 'In transit with STEADFAST', timestamp: '2026-12-15T17:12:00.000Z' },
          ],
        },
        notes: [
          'Rate-limited (60 req/min). Customer phone, street address, and COD financials are intentionally omitted from public responses.',
        ],
      },
      {
        id: 'tracking-history',
        category: 'tracking',
        method: 'GET',
        path: '/shipping/orders/:orderId/tracking-history',
        title: 'Detailed Order Tracking Timeline',
        summary:
          'Fetch live courier tracking steps for a store order. Returns live steps when the courier integration is CONNECTED; returns an empty steps array for unassigned or sandbox orders.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'orderId', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID.', example: 'ord_example_001' },
        ],
        responseExample: {
          orderId: 'ord_example_001',
          provider: 'STEADFAST',
          trackingCode: 'SF-98451230',
          consignmentId: '1424107',
          trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
          courierTrackingLink: 'https://steadfast.com.bd/t/SF-98451230',
          fulfillioTrackingUrl: 'https://fulfillio.online/tracking?trackingCode=SF-98451230',
          status: 'DISPATCHED',
          courierDeliveryStatus: 'in_transit',
          steps: [
            { status: 'picked_up', message: 'Parcel picked up from Dhaka Fulfillio Hub', timestamp: '2026-12-15T15:05:00.000Z' },
            { status: 'in_transit', message: 'Arrived at Dhanmondi Delivery Hub', timestamp: '2026-12-15T17:12:00.000Z' },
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
          'Instruct the assigned courier (Steadfast / Pathao / RedX) to recall an in-transit parcel belonging to your store back to the Fulfillio warehouse, automatically syncing OrderReturn status to COURIER_ASSIGNED and dispatching order.return_updated.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'orderId', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID.', example: 'ord_example_001' },
          { name: 'reason', in: 'body', type: 'string', required: false, description: 'Reason for courier recall/return.', example: 'Customer rescheduled and cancelled delivery' },
        ],
        requestBody: {
          reason: 'Customer cancelled delivery while parcel in transit',
        },
        responseExample: {
          id: 'ret_req_884',
          consignmentId: '1424107',
          status: 'pending',
        },
        notes: [
          'Requires the order to have an active courier assigned whose integration is CONNECTED and supports live return requests.',
        ],
      },
    ],
  },
  {
    id: 'memos-returns',
    title: 'Memos & Returns API',
    description:
      'Create, manage, and preview branded invoice/memo templates (with store email, logo upload/sync, and separate customer note cards), and submit/track return requests, cancelled restock status, and QC outcomes.',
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
          items: [
            {
              id: 'memo_1',
              merchantId: 'mrc_example_001',
              memoCode: 'MEMO-DEFAULT',
              name: 'Standard 4x6 Thermal',
              isDefault: true,
              layout: {
                paperSize: 'THERMAL_4X6',
                email: 'support@example.com',
                note: 'Thank you for shopping! Exchange within 7 days with invoice.',
                header: {
                  showLogo: true,
                  logoUrl: 'https://cdn.example.com/brand-logo.png',
                  storeName: 'Example Store',
                  email: 'orders@example.com',
                },
              },
              merchant: {
                id: 'mrc_example_001',
                merchantCode: 'MC-XXXX',
                businessName: 'Example Store',
                email: 'merchant@example.com',
                phone: '01700000000',
                logoUrl: 'https://cdn.example.com/brand-logo.png',
              },
            },
          ],
        },
        notes: [
          'This endpoint returns a JSON array of MemoTemplate objects directly.',
        ],
      },
      {
        id: 'create-memo',
        category: 'memos-returns',
        method: 'POST',
        path: '/memos',
        title: 'Create Custom Memo Template',
        summary:
          'Save a new branded invoice/packing-slip template with a unique memoCode (or auto-generated code) and optional store email, logo, and layout for order attribution and warehouse printing.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        params: [
          { name: 'name', in: 'body', type: 'string', required: true, description: 'Human-readable template name.', example: 'Eid Promo Thermal Slip' },
          { name: 'memoCode', in: 'body', type: 'string', required: false, description: 'Unique immutable template code (auto-generated as MEMO-XXXXXX if omitted).', example: 'MEMO-EID-PROMO' },
          { name: 'isDefault', in: 'body', type: 'boolean', required: false, description: 'Set as the default memo template for your store (unsets previous default).', example: 'false' },
          { name: 'logoUrl', in: 'body', type: 'string', required: false, description: 'Optional store/brand logo as a public https:// image URL or base64 data URI (data:image/png|jpeg|webp|gif;base64,..., max 2 MB). Automatically synced with layout.logoUrl and layout.header.logoUrl.', example: 'https://cdn.example.com/brand-logo.png' },
          { name: 'note', in: 'body', type: 'string', required: false, description: 'Optional merchant custom bottom note printed at the bottom of the memo (max 1000 chars). Synced automatically with layout.note, layout.footer.note, and layout.footer.thankYouMessage; omitted from printed memos if blank.', example: 'Enjoy 10% off your next order with code EID10.' },
          { name: 'footerNote', in: 'body', type: 'string', required: false, description: 'Alias for top-level note (max 1000 chars). Custom bottom note printed at the bottom of the memo; synced automatically with layout.note, layout.footer.note, and layout.footer.thankYouMessage, and omitted from printed memos if blank.', example: 'Enjoy 10% off your next order with code EID10.' },
          { name: 'layout', in: 'body', type: 'object', required: true, description: 'JSON template layout configuration (resellerName, phone, email, address, note, header, fields, footer, paperSize). Supports layout.logoUrl and layout.header.logoUrl (kept in sync automatically).' },
        ],
        requestBody: {
          memoCode: 'MEMO-EID-PROMO',
          name: 'Eid Promo Thermal Slip',
          isDefault: false,
          note: 'Enjoy 10% off your next order with code EID10.',
          layout: {
            email: 'support@example.com',
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo.png',
              storeName: 'Example Store',
              brandColor: '#F97316',
              phone: '01700000000',
              email: 'orders@example.com',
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
            email: 'support@example.com',
            note: 'Enjoy 10% off your next order with code EID10.',
            logoUrl: 'https://cdn.example.com/brand-logo.png',
            paperSize: 'THERMAL_4X6',
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo.png',
              storeName: 'Example Store',
              brandColor: '#F97316',
              phone: '01700000000',
              email: 'orders@example.com',
            },
            footer: {
              note: 'Enjoy 10% off your next order with code EID10.',
              thankYouMessage: 'Enjoy 10% off your next order with code EID10.',
            },
          },
          createdAt: '2026-12-15T10:15:00.000Z',
        },
        notes: [
          'To supply a custom memo bottom note when creating a memo via API, pass top-level note (or footerNote) or set layout.note / layout.footer.note / layout.footer.thankYouMessage (max 1000 chars). All note fields stay synced automatically, and blank notes are omitted from printed memos.',
          'Logos accept public HTTPS URLs or raster base64 data URIs (PNG, JPEG, WEBP, GIF up to 2 MB). SVG and unsafe schemes (javascript:, http:// in production, private/internal IPs) are rejected.',
          'Prefer uploading a raw image file instead of base64 JSON? Create the memo first, then call POST /api/memos/:id/logo with multipart/form-data.',
          'paperSize accepts A4, A5, THERMAL_4X6, or POS_80MM. On 4x6 thermal stickers, long product titles are compactly shortened and the store logo also renders on separate personalNote cards.',
        ],
      },
      {
        id: 'update-memo',
        category: 'memos-returns',
        method: 'PATCH',
        path: '/memos/:id',
        title: 'Update Custom Memo Template',
        summary:
          'Edit an existing custom memo template (name, paper size, store branding, email, logo, footer note, or default flag). The template memoCode stays immutable so existing orders and webhook mappings remain intact.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        params: [
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Memo Template ID to update.', example: 'memo_2' },
          { name: 'name', in: 'body', type: 'string', required: false, description: 'Updated human-readable template name.', example: 'Eid Promo Thermal Slip (v2)' },
          { name: 'isDefault', in: 'body', type: 'boolean', required: false, description: 'Promote this template as the store default (unsets previous default).', example: 'true' },
          { name: 'logoUrl', in: 'body', type: 'string', required: false, description: 'Shortcut to update or clear the template logo (https:// URL or data:image/...;base64,..., max 2 MB). Pass "" to remove the logo.', example: 'https://cdn.example.com/brand-logo-v2.png' },
          { name: 'note', in: 'body', type: 'string', required: false, description: 'Shortcut to update or clear the merchant bottom note printed at the bottom of the memo (max 1000 chars). Synced automatically with layout.note, layout.footer.note, and layout.footer.thankYouMessage; pass "" to clear the memo bottom note.', example: 'Thank you for shopping! Exchange within 7 days with invoice.' },
          { name: 'footerNote', in: 'body', type: 'string', required: false, description: 'Alias for top-level note (max 1000 chars). Synced automatically with layout.note, layout.footer.note, and layout.footer.thankYouMessage; pass "" to clear the memo bottom note.', example: 'Thank you for shopping! Exchange within 7 days with invoice.' },
          { name: 'layout', in: 'body', type: 'object', required: false, description: 'Partial JSON template layout to merge with existing config (resellerName, phone, email, address, note, header, fields, footer, paperSize). Updating logoUrl at any level syncs layout.logoUrl and layout.header.logoUrl; pass "" to remove.' },
        ],
        requestBody: {
          name: 'Eid Promo Thermal Slip (v2)',
          isDefault: true,
          layout: {
            resellerName: 'Example Store BD',
            phone: '01700000000',
            email: 'support@example.com',
            address: 'House 12, Road 5, Dhanmondi, Dhaka',
            note: 'Thank you for shopping! Exchange within 7 days with invoice.',
            paperSize: 'THERMAL_4X6',
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo-v2.png',
              storeName: 'Example Store BD',
              brandColor: '#F97316',
              phone: '01700000000',
              email: 'orders@example.com',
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
            email: 'support@example.com',
            address: 'House 12, Road 5, Dhanmondi, Dhaka',
            note: 'Thank you for shopping! Exchange within 7 days with invoice.',
            logoUrl: 'https://cdn.example.com/brand-logo-v2.png',
            paperSize: 'THERMAL_4X6',
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/brand-logo-v2.png',
              storeName: 'Example Store BD',
              email: 'orders@example.com',
            },
          },
          createdAt: '2026-12-05T10:15:00.000Z',
          updatedAt: '2026-12-15T03:00:00.000Z',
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
          'Both thermal 4x6 stickers, inside-parcel customer note cards, and worker-rendered PDF invoices automatically render the attached logo.',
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
          'Compile and return the structured invoice data rendered for one of your store orders, including template layout, merchant branding (name, email, phone, logoUrl), courierNote, line items, and financials. Strictly authenticated and tenant-isolated.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'orderId', in: 'path', type: 'string', required: true, description: 'Fulfillio Order ID belonging to your store.', example: 'ord_example_001' },
        ],
        responseExample: {
          orderId: 'ord_example_001',
          memoCode: 'MEMO-DEFAULT',
          template: {
            paperSize: 'THERMAL_4X6',
            email: 'support@example.com',
            note: 'Thank you for shopping! Exchange within 7 days with invoice.',
            header: { showLogo: true, storeName: 'Example Store', email: 'orders@example.com' },
          },
          footerNote: 'Thank you for shopping! Exchange within 7 days with invoice.',
          merchant: {
            name: 'Example Store',
            email: 'merchant@example.com',
            phone: '01700000000',
            logoUrl: 'https://cdn.example.com/brand-logo.png',
          },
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
            paymentStatus: 'Unpaid',
          },
          compiledAt: '2026-12-15T11:20:00.000Z',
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
          'Submit a customer return request from your external storefront (e.g. Supplyro) or portal for DISPATCHED, DELIVERED, PARTIAL_DELIVERED, or RETURNED orders. Fulfillio warehouse assigns a pickup courier, tracks return transit, and dispatches order.return_updated webhooks through RESTOCKED, PARTIAL_RESTOCKED, or UNSELLABLE QC disposition.',
        auth: 'JWT_OR_API_KEY',
        badge: 'New',
        params: [
          { name: 'orderId', in: 'body', type: 'string', required: true, description: 'Fulfillio Order ID or externalOrderId belonging to your store.', example: 'WEB-2026-1042' },
          { name: 'reason', in: 'body', type: 'string', required: false, description: 'Reason for the return request (max 500 chars).', example: 'Customer requested exchange / return' },
          { name: 'source', in: 'body', type: 'string', required: false, description: 'Origin label (defaults to API when authenticated via API key).', example: 'SUPPLYRO' },
        ],
        requestBody: {
          orderId: 'WEB-2026-1042',
          reason: 'Customer requested return after delivery',
          source: 'SUPPLYRO',
        },
        responseExample: {
          id: 'ret_req_001',
          orderId: 'ord_example_001',
          merchantId: 'mrc_example_001',
          status: 'RETURN_REQUESTED',
          source: 'SUPPLYRO',
          returnReason: 'Customer requested return after delivery',
          courierStatus: 'Awaiting warehouse courier assignment',
          requestedAt: '2026-12-15T09:15:00.000Z',
        },
      },
      {
        id: 'list-returns',
        category: 'memos-returns',
        method: 'GET',
        path: '/returns',
        title: 'List Return Requests & QC Outcomes',
        summary:
          'Retrieve all return requests (alias: GET /api/returns/requests), assigned return courier, transit history, and final warehouse QC disposition (RESTOCKED, PARTIAL_RESTOCKED, or UNSELLABLE).',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          items: [
            {
              id: 'ord_example_001',
              externalOrderId: 'WEB-2026-1042',
              merchantCode: 'MC-XXXX',
              returnStatus: 'RESTOCKED',
              source: 'SUPPLYRO',
              returnCourier: 'STEADFAST',
              returnTrackingCode: 'SF-8839201',
              courierStatus: 'Restocked to Warehouse',
              restockedBin: 'A-01-01',
              restockedQty: 1,
              unsellableQty: 0,
              inspectorNote: 'Sealed box intact',
              returnedAt: '2026-12-15T11:20:00.000Z',
            },
          ],
        },
        notes: [
          'This endpoint returns a JSON array of return records directly. GET /api/returns/requests is an identical alias.',
        ],
      },
      {
        id: 'list-cancelled-returns',
        category: 'memos-returns',
        method: 'GET',
        path: '/returns/cancelled',
        title: 'List Cancelled Orders & Restock Status',
        summary:
          'Retrieve all cancelled orders for your store along with cancellation reason, cleared pre-handover status, and whether reserved units have been restocked to a warehouse bin (isRestocked, restockedBin, restockedAt).',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          items: [
            {
              id: 'ord_example_002',
              externalOrderId: 'WEB-2026-1045',
              cancelReason: 'Customer requested cancellation before handover',
              cancelledAt: '2026-12-15T16:10:00.000Z',
              isRestocked: false,
              restockedAt: null,
              restockedBin: null,
            },
          ],
        },
        notes: [
          'This endpoint returns a JSON array directly. Stock recovery movements are also queryable at GET /api/returns/ledger.',
        ],
      },
      {
        id: 'return-stats',
        category: 'memos-returns',
        method: 'GET',
        path: '/returns/stats',
        title: 'Return Rate & Recovery Stats',
        summary: 'Get aggregate RTO counts, cancelled order counts, restocked units, quarantined units, and return rate percentage for your store.',
        auth: 'JWT_OR_API_KEY',
        responseExample: {
          totalReturnedOrders: 18,
          totalCancelledOrders: 9,
          totalDispatchedOrders: 412,
          totalRestockedUnits: 24,
          totalQuarantineUnits: 2,
          returnRate: 4.37,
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
          'Returns your real-time withdrawable balance, ready-to-claim earnings, pending return-window holds, 3PL fee breakdown, chart buckets, and payout history.',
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
            nextScheduledPayoutDate: '2026-12-20',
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
        params: [
          { name: 'claimAll', in: 'body', type: 'boolean', required: false, description: 'Set true to claim all READY_TO_CLAIM earnings.', example: 'true' },
          { name: 'earningIds', in: 'body', type: 'string[]', required: false, description: 'Specific earning IDs to claim when claimAll is false.' },
        ],
        requestBody: {
          claimAll: true,
        },
        responseExample: {
          claimedCount: 9,
          claimedAmount: 12450,
          summary: {
            availableBalance: 60650,
            readyToClaim: 0,
            withdrawableTotal: 60650,
          },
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
          { name: 'amount', in: 'body', type: 'number', required: true, description: 'Withdrawal amount in BDT (must be <= withdrawableTotal).', example: '25000' },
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
          requestCode: 'PR-412890-42',
          amount: 25000,
          method: 'BKASH',
          provider: 'bKash Merchant',
          status: 'PENDING',
          requestedAt: '2026-12-15T18:00:00.000Z',
        },
      },
      {
        id: 'list-payouts',
        category: 'billing',
        method: 'GET',
        path: '/billing/payout-requests',
        title: 'List Payouts & Digital Proof Receipts',
        summary:
          'Fetch your payout withdrawal history including status, TrxID, downloadable digital payment receipt URLs, and aggregate payout stats.',
        auth: 'JWT_OR_API_KEY',
        params: [
          { name: 'status', in: 'query', type: 'enum', required: false, description: 'PENDING, ACCEPTED, PAID, REJECTED, or CANCELLED.', example: 'PAID' },
          { name: 'method', in: 'query', type: 'enum', required: false, description: 'BKASH, NAGAD, ROCKET, or BANK_TRANSFER.', example: 'BKASH' },
          { name: 'search', in: 'query', type: 'string', required: false, description: 'Filter by requestCode, accountNumber, or TrxID.' },
        ],
        responseExample: {
          items: [
            {
              id: 'pay_7721',
              requestCode: 'PR-412890-42',
              amount: 25000,
              method: 'BKASH',
              status: 'PAID',
              trxId: 'BKS9A8F210X',
              proofDocumentUrl: 'https://cdn.fulfillio.online/receipts/PR-412890-42.png',
              paidAt: '2026-12-15T11:00:00.000Z',
            },
          ],
          stats: {
            totalRequests: 6,
            pendingRequests: 1,
            acceptedRequests: 0,
            paidRequests: 5,
            rejectedRequests: 0,
            cancelledRequests: 0,
            totalPendingAmount: 25000,
            totalPaidAmount: 145000,
          },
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
          { name: 'id', in: 'path', type: 'string', required: true, description: 'Payout Request ID or requestCode.', example: 'pay_7721' },
        ],
        responseExample: {
          id: 'pay_7721',
          requestCode: 'PR-412890-42',
          amount: 25000,
          status: 'CANCELLED',
        },
      },
    ],
  },
  {
    id: 'integrations',
    title: 'WooCommerce & Store Sync API',
    description:
      'Dedicated API-key-protected endpoints for WooCommerce and custom storefront sync.',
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
        params: [
          { name: 'externalId', in: 'body', type: 'string', required: true, description: 'External CMS product ID.', example: 'wc_prod_512' },
          { name: 'title', in: 'body', type: 'string', required: true, description: 'Product title.', example: 'Classic Leather Wallet' },
          { name: 'sku', in: 'body', type: 'string', required: true, description: 'Base SKU (automatically prefixed with your merchantCode if needed).', example: 'WALLET-BLK-01' },
          { name: 'price', in: 'body', type: 'number', required: true, description: 'Unit price in BDT.', example: '890' },
          { name: 'barcode', in: 'body', type: 'string', required: false, description: 'Optional EAN/UPC barcode.', example: '8941234567890' },
        ],
        requestBody: {
          externalId: 'wc_prod_512',
          title: 'Classic Leather Wallet',
          sku: 'WALLET-BLK-01',
          price: 890,
          barcode: '8941234567890',
        },
        responseExample: {
          id: 'prod_9012',
          merchantId: 'mrc_example_001',
          title: 'Classic Leather Wallet',
          baseSku: 'WALLET-BLK-01',
          variants: [
            {
              id: 'var_9012',
              sku: 'MC-XXXX-WALLET-BLK-01',
              title: 'Classic Leather Wallet',
              price: 890,
              barcode: '8941234567890',
            },
          ],
        },
      },
      {
        id: 'wc-order-webhook',
        category: 'integrations',
        method: 'POST',
        path: '/integrations/woocommerce/orders',
        title: 'WooCommerce Order Webhook (Use POST /orders)',
        summary:
          'Currently returns 501 Not Implemented. Direct raw WooCommerce order webhooks are disabled; submit storefront orders directly to POST /api/orders using your X-Fulfillio-Api-Key.',
        auth: 'API_KEY',
        badge: 'Use POST /orders',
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
          statusCode: 501,
          message: 'Direct WooCommerce order webhook ingestion is not yet enabled. Submit orders via POST /api/orders with X-Fulfillio-Api-Key.',
          error: 'Not Implemented',
        },
        errorExample: {
          statusCode: 501,
          message: 'Direct WooCommerce order webhook ingestion is not yet enabled. Submit orders via POST /api/orders with X-Fulfillio-Api-Key.',
          error: 'Not Implemented',
        },
        notes: [
          'Send WooCommerce, Shopify, or custom storefront orders directly to POST /api/orders with X-Fulfillio-Api-Key for full atomic stock reservation, fraud checks, and idempotency.',
        ],
      },
    ],
  },
];

export const WEBHOOK_EVENTS: WebhookEventDoc[] = [
  {
    event: 'order.packed',
    category: 'Orders',
    title: 'Order Packed & Barcode Verified',
    description: 'Fired when warehouse staff complete barcode scan verification and lock/print your 4x6 thermal memo.',
    payload: {
      event: 'order.packed',
      timestamp: 1796038200000,
      payload: {
        orderId: 'ord_example_001',
        memoCode: 'MEMO-DEFAULT',
        packedAt: '2026-12-15T14:10:00.000Z',
      },
    },
  },
  {
    event: 'order.courier_booked',
    category: 'Orders',
    title: 'Courier Booked & Tracking Link Ready',
    description:
      'Fired immediately when a parcel is booked with Steadfast, Pathao, or RedX (single, bulk, or async). Includes the direct courier tracking link and Fulfillio public tracking URL so you can display tracking on your website or SMS it to customers.',
    payload: {
      event: 'order.courier_booked',
      timestamp: 1796039100000,
      payload: {
        orderId: 'ord_example_001',
        externalOrderId: 'WEB-2026-1042',
        status: 'PACKED',
        courierProvider: 'STEADFAST',
        courierDeliveryStatus: 'in_review',
        consignmentId: '1424107',
        trackingCode: 'SF-98451230',
        trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        courierTrackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        fulfillioTrackingUrl: 'https://fulfillio.online/tracking?trackingCode=SF-98451230',
        codAmount: 1470,
        isSimulated: false,
        bookedAt: '2026-12-15T14:25:00.000Z',
      },
    },
  },
  {
    event: 'order.dispatched',
    category: 'Orders',
    title: 'Order Dispatched / Courier Transit Updated',
    description: 'Fired when a handed-over parcel moves through courier transit stages (picked_up, in_transit, out_for_delivery).',
    payload: {
      event: 'order.dispatched',
      timestamp: 1796045400000,
      payload: {
        orderId: 'ord_example_001',
        externalOrderId: 'WEB-2026-1042',
        status: 'DISPATCHED',
        courierProvider: 'STEADFAST',
        courierDeliveryStatus: 'in_transit',
        consignmentId: '1424107',
        trackingCode: 'SF-98451230',
        trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        courierTrackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        fulfillioTrackingUrl: 'https://fulfillio.online/tracking?trackingCode=SF-98451230',
        codAmount: 1470,
        updatedAt: '2026-12-15T15:00:00.000Z',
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
        externalOrderId: 'WEB-2026-1042',
        status: 'DELIVERED',
        courierProvider: 'STEADFAST',
        courierDeliveryStatus: 'delivered',
        consignmentId: '1424107',
        trackingCode: 'SF-98451230',
        trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        courierTrackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        fulfillioTrackingUrl: 'https://fulfillio.online/tracking?trackingCode=SF-98451230',
        codAmount: 1470,
        updatedAt: '2026-12-15T18:22:00.000Z',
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
        externalOrderId: 'WEB-2026-1042',
        status: 'PARTIAL_DELIVERED',
        courierProvider: 'STEADFAST',
        courierDeliveryStatus: 'partial_delivered',
        consignmentId: '1424107',
        trackingCode: 'SF-98451230',
        trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        courierTrackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        fulfillioTrackingUrl: 'https://fulfillio.online/tracking?trackingCode=SF-98451230',
        codAmount: 1470,
        note: 'Customer kept 1 unit and returned 1 unit due to size.',
        updatedAt: '2026-12-15T18:30:00.000Z',
      },
    },
  },
  {
    event: 'order.returned',
    category: 'Orders',
    title: 'Order Returned (RTO)',
    description: 'Fired when a courier marks a dispatched parcel as cancelled/returned to origin (RTO).',
    payload: {
      event: 'order.returned',
      timestamp: 1796218200000,
      payload: {
        orderId: 'ord_example_001',
        externalOrderId: 'WEB-2026-1042',
        status: 'RETURNED',
        courierProvider: 'STEADFAST',
        courierDeliveryStatus: 'cancelled',
        consignmentId: '1424107',
        trackingCode: 'SF-98451230',
        trackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        courierTrackingLink: 'https://steadfast.com.bd/t/SF-98451230',
        fulfillioTrackingUrl: 'https://fulfillio.online/tracking?trackingCode=SF-98451230',
        codAmount: 1470,
        updatedAt: '2026-12-15T19:00:00.000Z',
      },
    },
  },
  {
    event: 'order.return_updated',
    category: 'Orders',
    title: 'Return Request & QC Disposition Updated',
    description:
      'Fired whenever a return request is created (RETURN_REQUESTED), assigned to a courier (COURIER_ASSIGNED), moves in return transit, arrives at the Fulfillio warehouse (ARRIVED_AT_WAREHOUSE), or finishes QC (RESTOCKED, PARTIAL_RESTOCKED, UNSELLABLE).',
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
        inspectorNote: 'Outer box sealed, all units pass QC',
        updatedAt: '2026-12-15T19:30:00.000Z',
      },
    },
  },
  {
    event: 'product.approved',
    category: 'Inventory',
    title: 'Product Submission Approved',
    description: 'Fired when warehouse staff approve a product specification (before physical stock is stored).',
    payload: {
      event: 'product.approved',
      timestamp: 1796046000000,
      payload: {
        fulfillioProductId: 'prod_881a',
        productId: 'prod_881a',
        baseSku: 'POLO-01',
        sku: 'POLO-01',
        status: 'APPROVED',
        lifecycleStatus: 'APPROVED',
        totalStock: 0,
        variants: [
          {
            id: 'var_991',
            sku: 'MC-XXXX-POLO-01-BLK-L',
            title: 'Black / L',
            color: 'Black',
            size: 'L',
            stock: 0,
            quantityAvailable: 0,
          },
        ],
      },
    },
  },
  {
    event: 'product.published',
    category: 'Inventory',
    title: 'Product Stocked & Published',
    description: 'Fired when initial physical stock is accepted into a warehouse bin and the product becomes ACTIVE/STOCK_STORED for ordering.',
    payload: {
      event: 'product.published',
      timestamp: 1796048000000,
      payload: {
        fulfillioProductId: 'prod_881a',
        productId: 'prod_881a',
        baseSku: 'POLO-01',
        sku: 'POLO-01',
        status: 'STOCK_STORED',
        lifecycleStatus: 'ACTIVE',
        totalStock: 200,
        variants: [
          {
            id: 'var_991',
            sku: 'MC-XXXX-POLO-01-BLK-L',
            title: 'Black / L',
            color: 'Black',
            size: 'L',
            stock: 200,
            quantityAvailable: 200,
          },
        ],
      },
    },
  },
  {
    event: 'product.rejected',
    category: 'Inventory',
    title: 'Product Submission Rejected',
    description: 'Fired when warehouse staff reject a product submission with a review reason.',
    payload: {
      event: 'product.rejected',
      timestamp: 1796049000000,
      payload: {
        fulfillioProductId: 'prod_881a',
        productId: 'prod_881a',
        baseSku: 'POLO-01',
        sku: 'POLO-01',
        status: 'REJECTED',
        lifecycleStatus: 'REJECTED',
        totalStock: 0,
        variants: [],
        reason: 'Missing product specification or damaged sample',
      },
    },
  },
  {
    event: 'inventory.updated',
    category: 'Inventory',
    title: 'Warehouse Stock Adjusted / Replenished',
    description: 'Fired when restock receiving or warehouse stock adjustments change available variant stock levels.',
    payload: {
      event: 'inventory.updated',
      timestamp: 1796050000000,
      payload: {
        fulfillioProductId: 'prod_881a',
        productId: 'prod_881a',
        baseSku: 'POLO-01',
        sku: 'POLO-01',
        status: 'STOCK_STORED',
        lifecycleStatus: 'ACTIVE',
        totalStock: 148,
        variants: [
          {
            id: 'var_991',
            sku: 'MC-XXXX-POLO-01-BLK-L',
            title: 'Black / L',
            color: 'Black',
            size: 'L',
            stock: 148,
            quantityAvailable: 148,
          },
        ],
        items: [{ sku: 'MC-XXXX-POLO-01-BLK-L', stock: 148 }],
      },
    },
  },
  {
    event: 'ping.test_event',
    category: 'System',
    title: 'Webhook Test Ping',
    description: 'Sent when you call POST /api/merchants/webhooks/test or click "Send Test Ping" inside Merchant Portal → API Keys & Webhooks.',
    payload: {
      event: 'ping.test_event',
      timestamp: 1796040000000,
      payload: {
        merchantCode: 'MC-XXXX',
        test: true,
        message: 'Fulfillio webhook handshake test',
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
    description: 'New order, product, restock, API key, or payout resource was created.',
    resolution: 'Store the returned id / externalOrderId for future lookups.',
  },
  {
    code: 400,
    name: 'Bad Request',
    description: 'Missing required fields (e.g. memoCode or items), invalid webhook URL, or invalid state transition (such as cancelling or reverting a post-handover DISPATCHED order).',
    resolution: 'Inspect the message field in the JSON error response and verify payload types and order status.',
  },
  {
    code: 401,
    name: 'Unauthorized',
    description: 'Missing, invalid, expired, or revoked X-Fulfillio-Api-Key (fails closed even if a Bearer JWT is also sent) or expired Bearer JWT token.',
    resolution: 'Verify your named API key in Merchant Portal → API Keys and ensure your merchant account is APPROVED.',
  },
  {
    code: 403,
    name: 'Forbidden',
    description: 'Your API key or role does not have permission to access this endpoint (e.g. setting warehouse/delivery statuses on PATCH /orders/:id/status, or calling JWT-only payout/key endpoints with an API key).',
    resolution: 'Use a Bearer JWT for sensitive payout/webhook/key endpoints, and restrict merchant status updates to CANCELLED or PENDING.',
  },
  {
    code: 404,
    name: 'Not Found',
    description: 'The specified orderId, productId, memoId, or tracking code does not exist in your tenant scope.',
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
