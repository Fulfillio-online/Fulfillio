# Production Modular Monolith SaaS — Tech Stack, File Architecture & System Design Blueprint

> **Purpose:** A clean, battle-tested, reusable architecture blueprint for building multi-tenant SaaS, WMS, ERP, E-commerce, or B2B platforms.  
> **Rule of Thumb:** Every tool and pattern here is chosen for **reliability, speed, low ops cost, and zero bloat**. Anti-patterns (e.g., mixed UI libraries, `localStorage` data sync, untyped `@Body() any`, in-memory state, runtime raw SQL migrations) have been intentionally removed and replaced with production-grade standards.

---

## 1. Recommended Technology Stack

| Layer | Technology | Why This (and Not the Alternatives) |
| :--- | :--- | :--- |
| **Monorepo & Build** | `pnpm` + **Turborepo** + **TypeScript 5+** | Fast installs, cached builds, shared types/schemas between frontend, API, and worker. |
| **Frontend Framework** | **Next.js 15+ (App Router)** + **React 19** | SSR/RSC support, clean file-based routing, great SEO + fast dashboard navigation. |
| **Styling & UI System** | **Tailwind CSS** + **Radix UI / shadcn/ui** + **Lucide Icons** | Single consistent design system, tiny bundle size, zero CSS specificity wars *(no MUI/Emotion bloat)*. |
| **Charts & Data Viz** | **Recharts** (or **Tremor**) | Lightweight, Tailwind-friendly, responsive charts without pulling in a second UI framework. |
| **Frontend Server State** | **TanStack React Query** | Single source of truth from API, automatic caching, background refetch, optimistic updates *(replaces `localStorage` business-data syncing)*. |
| **Forms & Client Validation** | **React Hook Form** + **Zod** | Fast uncontrolled forms with schema validation shared directly with the backend. |
| **Backend Framework** | **NestJS 11** (Modular Monolith) | Strict module boundaries, DI, guards, interceptors, easy to onboard devs & scale. |
| **API Validation & Contracts** | **Zod** or **class-validator DTOs** (shared in `packages/contracts`) | Every endpoint strictly validated at the boundary *(never `@Body() body: any`)*. |
| **Primary Database & ORM** | **PostgreSQL 16+** + **Prisma ORM** (with versioned migrations) | ACID transactions, `SELECT ... FOR UPDATE` row locking, JSONB support, strict schema migrations via `prisma migrate deploy`. |
| **Cache, Locks & Queues** | **Redis 7+** + **BullMQ** | Distributed rate limiting, idempotency keys, session revocation, and reliable background job queues. |
| **Background Worker** | Standalone **Node.js + TypeScript** (`apps/worker`) + **BullMQ** | Isolates heavy CPU/IO tasks (PDF generation, emails, webhooks, 3rd-party courier/payment APIs) from the main API process. |
| **Object / Media Storage** | **Cloudflare R2** (or **AWS S3 / MinIO**) | Presigned direct uploads; stores only short CDN URLs in PostgreSQL *(never base64 blobs in DB)*. |
| **Logging & Monitoring** | **Pino** (`nestjs-pino`) + **Sentry** + `/api/health` | Fast structured JSON logs with `requestId`/`tenantId`, real-time error alerts, uptime checks. |
| **Auth & Security** | **HttpOnly Secure Cookies** (or short-lived JWT + Refresh Rotation) + **SHA-256 API Keys** + `bcrypt`/`argon2` | Protects against XSS token theft, allows instant session revocation, safe machine-to-machine webhooks. |
| **Container & Deployment** | **Docker** + **Dokploy** (built-in Traefik + Auto SSL) | Self-hosted Vercel/Render experience on your own VPS at a fraction of the cost. *(Use **Caddy** only if deploying via raw `docker-compose` without Dokploy.)* |
| **Testing & CI/CD** | **Vitest / Jest** + **Playwright** (E2E) + **GitHub Actions** | Automated typecheck, lint, unit, and integration tests before every deploy. |

---

## 2. Clean Monorepo File Architecture

Use this exact folder structure when bootstrapping a new project. Keep individual files focused (**200–400 lines max**) — split by sub-domain before any file grows into a "God file".

```text
my-saas-platform/
├── .github/
│   └── workflows/
│       └── ci.yml                       # Lint, typecheck, unit & integration tests on PR/push
│
├── apps/
│   ├── api/                             # NestJS Modular Monolith (Port 4000)
│   │   ├── prisma/
│   │   │   ├── schema.prisma            # Single source of truth DB schema
│   │   │   ├── migrations/              # Versioned SQL migrations (prisma migrate deploy)
│   │   │   └── seed.ts                  # Dev-only seed script (never runs in prod)
│   │   ├── src/
│   │   │   ├── common/
│   │   │   │   ├── decorators/          # @CurrentUser, @CurrentTenant, @Roles, @RateLimit
│   │   │   │   ├── filters/             # Global HttpExceptionFilter + PrismaExceptionFilter
│   │   │   │   ├── guards/              # JwtOrApiKeyGuard, RolesGuard, RedisRateLimitGuard
│   │   │   │   ├── interceptors/        # RequestId & Pino structured logging interceptor
│   │   │   │   └── utils/               # Tenant scope helpers, error code constants
│   │   │   ├── config/                  # Typed env validation (Zod/Joi — fail fast on missing secrets)
│   │   │   ├── prisma/                  # PrismaService + Tenant Isolation Client Extension
│   │   │   ├── redis/                   # Shared IORedis client (rate limit, idempotency, cache)
│   │   │   ├── storage/                 # S3 / Cloudflare R2 presigned upload service
│   │   │   ├── queue/                   # BullMQ job producers ONLY (no heavy processing here)
│   │   │   ├── health/                  # GET /api/health (DB + Redis liveness/readiness)
│   │   │   ├── modules/                 # Domain Modules (strict boundaries)
│   │   │   │   ├── auth/                # Login, refresh rotation, API keys, RBAC
│   │   │   │   ├── tenants/             # Tenant/Merchant onboarding, settings, billing plan
│   │   │   │   ├── users/               # Staff/Team accounts & permissions
│   │   │   │   ├── catalog/             # Products, variants, SKUs
│   │   │   │   ├── inventory/           # Split into: stock.repo, reservation.repo, audit.repo
│   │   │   │   ├── orders/              # controller + service + repo + dto/ + state-machine.ts
│   │   │   │   ├── billing/             # Ledger, invoices, payouts, settlements
│   │   │   │   ├── integrations/        # Verified HMAC webhooks (Shopify/Woo/Stripe/Couriers)
│   │   │   │   └── notifications/       # In-app alerts, email/SMS/webhook event dispatch
│   │   │   ├── app.module.ts
│   │   │   └── main.ts                  # Global Prefix, ValidationPipe, ExceptionFilters, CORS
│   │   └── test/                        # Integration & E2E API tests against test PostgreSQL
│   │
│   ├── web/                             # Next.js App Router Frontend (Port 3000)
│   │   └── src/
│   │       ├── app/                     # Thin route pages ONLY (no heavy business logic)
│   │       │   ├── (marketing)/         # Public landing, pricing, docs
│   │       │   ├── (auth)/              # Login, register, forgot password
│   │       │   ├── admin/               # Admin portal routes
│   │       │   └── portal/              # Tenant/Merchant portal routes
│   │       ├── components/
│   │       │   ├── ui/                  # Atomic primitives (Button, Badge, Card, Modal, Table)
│   │       │   └── layout/              # Sidebar, Header, ErrorBoundary, QueryProvider
│   │       ├── features/                # Feature-sliced domain UI (keep components < 300 lines)
│   │       │   ├── orders/
│   │       │   │   ├── api/             # Typed API calls + TanStack Query hooks (useOrders)
│   │       │   │   ├── components/      # OrderTable, OrderModal, OrderDetails
│   │       │   │   └── schemas/         # Zod form schemas
│   │       │   ├── inventory/
│   │       │   └── billing/
│   │       └── lib/
│   │           ├── api-client.ts        # Single fetch wrapper (auth, timeout, typed errors)
│   │           ├── query-client.ts      # TanStack Query config & query keys
│   │           └── utils.ts             # cn(), currency/date formatters
│   │
│   └── worker/                          # Standalone BullMQ Consumer Process
│       └── src/
│           ├── config/                  # Redis, DB, concurrency config
│           ├── processors/              # pdf.processor, email.processor, webhook.processor
│           └── main.ts                  # Worker bootstrap + graceful SIGTERM shutdown
│
├── packages/
│   ├── contracts/                       # Shared Enums, Error Codes, Zod Schemas, API DTO Types
│   ├── ui/                              # Optional shared Tailwind UI primitives
│   └── config/                          # Shared tsconfig, eslint, prettier configs
│
├── infra/
│   ├── docker/
│   │   ├── Dockerfile.api
│   │   ├── Dockerfile.web
│   │   └── Dockerfile.worker
│   └── caddy/                           # Only needed for manual VPS deploy without Dokploy
│       └── Caddyfile
│
├── docker-compose.yml                   # Local dev: PostgreSQL 16 + Redis 7 (+ MinIO optional)
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

---

## 3. System Design & Architecture Blueprint

### 3.1 High-Level System Architecture

```mermaid
flowchart TD
    Client["Web Browser / Mobile / 3rd-Party Store"] --> Edge["Dokploy Traefik / Caddy (Auto HTTPS & Routing)"]
    Edge -->|"app.domain.com"| Web["Next.js Web App (TanStack Query + Tailwind)"]
    Edge -->|"api.domain.com"| API["NestJS Modular Monolith API"]
    Web -->|"Typed REST + Auth Cookie/JWT"| API

    API -->|"ACID Transactions + Row Locks"| PG[("PostgreSQL 16 (Primary DB)")]
    API -->|"Rate Limit, Idempotency, Cache, Queues"| Redis[("Redis 7 + BullMQ")]
    API -->|"Presigned Upload URLs"| Storage[("Cloudflare R2 / S3")]
    Client -.->|"Direct Media Upload"| Storage

    Redis -->|"Async Jobs"| Worker["Standalone BullMQ Worker (PDF, Webhooks, Emails, Couriers)"]
    Worker --> PG
    Worker --> Storage
    Worker --> External["External APIs (Couriers, Payment Gateways, Store Webhooks)"]
```

---

### 3.2 Core Architectural Rules (Non-Negotiable)

#### 1. Strict Multi-Tenancy Isolation
- Every tenant-owned table MUST have `tenantId String` (e.g., `merchantId`) and composite indexes: `@@index([tenantId, status])`, `@@index([tenantId, createdAt])`.
- **Never** trust `tenantId` from request body/headers for non-admin users — always derive it from the verified JWT / API Key.
- **Never** fall back to a default tenant (like `MC-101`) when a tenant is missing — always fail closed with `403 Forbidden` or `404 Not Found`.
- Enforce tenant scoping automatically via a **Prisma Client Extension** or **PostgreSQL Row-Level Security (RLS)** so no developer can accidentally forget `where: { tenantId }`.

#### 2. Atomic Transactions & Concurrency Control
- Any multi-step write that touches money or stock (e.g., **Reserve Stock + Create Order + Write Audit Log**) MUST execute inside a **single `prisma.$transaction()`**.
- Use `SELECT ... FOR UPDATE` inside that transaction to prevent race conditions / overselling when two requests hit the same SKU at the same millisecond.
- Protect mutating endpoints (`POST /orders`, `POST /payouts`) with a **Redis or DB-backed `Idempotency-Key`** (with TTL or unique DB constraint) — never a Node.js `Map` in RAM.

#### 3. Single Source of Truth on the Frontend
- **Backend PostgreSQL API is the ONLY source of truth.**
- Use **TanStack React Query** for all server data (`orders`, `products`, `inventory`, `memos`, `profile`).
- After any mutation (`createOrder`, `cancelOrder`, `updateStock`), call `queryClient.invalidateQueries(...)` so the UI always reflects real DB state.
- **Never** store business entities (orders, products, stock counts, memos) in `localStorage`.

#### 4. Strict API Boundary Validation & Error Contract
- Every `POST`/`PATCH`/`PUT` endpoint MUST have a typed DTO (`class-validator` or `Zod`) — **zero `@Body() body: any`**.
- Register a **Global `HttpExceptionFilter` + `PrismaExceptionFilter`** in `main.ts` so every error returns a predictable JSON shape:
  ```json
  {
    "statusCode": 409,
    "errorCode": "INSUFFICIENT_STOCK",
    "message": "Insufficient stock for SKU-RED-L (Requested: 5, Available: 2)",
    "requestId": "req_01J...",
    "timestamp": "2026-12-04T00:00:00.000Z"
  }
  ```
- Never wrap all exceptions into `400 BadRequestException` inside controllers — preserve real HTTP status codes (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`).

#### 5. Authentication & Security Hardening
- Prefer **HttpOnly, Secure, SameSite cookies** for browser sessions, with **short-lived Access Tokens (15–30 min)** + **Refresh Token Rotation** stored hashed in DB/Redis.
- Validate account/tenant active status (`isActive`, `status === 'APPROVED'`) on refresh or via fast Redis cache so suspended accounts are blocked immediately.
- Fail fast at startup if `JWT_ACCESS_SECRET` or `DATABASE_URL` is missing/weak in production.
- Store **Rate Limiting** counters in **Redis** (`@nestjs/throttler` + Redis storage), not process RAM.

#### 6. Database Migration Discipline
- Use **versioned Prisma Migrations** (`prisma migrate dev` locally, `prisma migrate deploy` in CI/production startup).
- **Never** run `prisma db push` in production and **never** run multi-statement `$executeRawUnsafe` self-healing SQL in `onModuleInit()`.

#### 7. Media & File Uploads
- Never send multi-megabyte base64 images inside JSON payloads or save them in PostgreSQL.
- Flow: Client requests presigned URL from API → Client uploads directly to **Cloudflare R2 / S3** → Client saves the resulting CDN URL in DB.

#### 8. Background Jobs & External Integrations
- Any task taking >500ms or calling a 3rd-party API (PDF rendering, courier booking, emails, outbound webhooks) goes into **BullMQ (Redis)** and is processed by `apps/worker` with exponential backoff retries + Dead Letter Queue logging.
- Verify all inbound webhooks with **HMAC-SHA256** (`req.rawBody`).

---

## 4. Anti-Patterns Removed (What NOT to Repeat)

| What We Removed | Why It Causes Production Bugs | What Replaces It |
| :--- | :--- | :--- |
| `localStorage` business-data sync (`warehouseSync.ts`) | Stale stock, cross-tenant cache leaks, multi-device desync | **TanStack React Query** + PostgreSQL API |
| Silent default tenant fallback (`MC-101`) | New tenants accidentally read/write another tenant's data | Fail-closed `403`/`404` + Prisma Tenant Extension / RLS |
| Separate stock-reserve & order-create DB calls | Ghost reserved stock if order insert fails | Single `prisma.$transaction()` with `FOR UPDATE` |
| `@Body() body: any` in controllers | Bypasses NestJS `ValidationPipe` completely | Strict DTOs / shared **Zod** schemas |
| In-memory `Map` for idempotency & rate limits | Breaks on restart or horizontal scaling | **Redis** + DB unique `idempotencyKey` |
| Mixed **Tailwind + MUI + Emotion** | Heavy JS bundle, slow load, CSS conflicts | **Tailwind CSS + Radix/shadcn + Recharts** |
| Runtime `$executeRawUnsafe` multi-SQL migrations | Fails on Neon/Postgres prepared statements (`42601`) | Versioned `prisma migrate deploy` |
| Base64 images in PostgreSQL | Bloated DB, slow API, 10MB body limits | **Cloudflare R2 / S3** presigned uploads |
| Giant 1,000–4,500 line God files | Fragile edits, hard reviews, slow React renders | Domain-split modules (< 400 lines/file) |

---

## 5. Quick-Start Checklist for Any New Project

When starting a brand-new project using this blueprint:

1. **Bootstrap Monorepo:** Init `pnpm` workspace + `turbo.json` with `apps/web`, `apps/api`, `apps/worker`, and `packages/contracts`.
2. **Define Core Schema First:** Design `Tenant`, `User`, and core domain tables in `prisma/schema.prisma` with `tenantId` + composite indexes, then run `prisma migrate dev --name init`.
3. **Wire Cross-Cutting Foundations Day 1:**
   - Env validation (`config/`)
   - Global `ValidationPipe` + `HttpExceptionFilter` + `PrismaExceptionFilter`
   - `nestjs-pino` logger + `/api/health`
   - Redis client + `RedisRateLimitGuard`
   - Tenant isolation extension on `PrismaService`
4. **Set Up Frontend Core Day 1:**
   - Tailwind + shadcn/ui + `TanStack QueryProvider`
   - Single typed `api-client.ts` (zero `localStorage` business caching)
5. **Add CI Before Feature #1:** GitHub Actions running `pnpm lint`, `pnpm build`, and `pnpm test` on every push.
6. **Deploy via Dokploy:** Connect GitHub repo → deploy `web`, `api`, `worker`, `postgres`, `redis` with auto-SSL via Dokploy's built-in Traefik.
