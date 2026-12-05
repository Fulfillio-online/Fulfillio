# Full-Stack SaaS Architecture & Tech Stack Blueprint

> **Reference Project:** Fulfillio (Enterprise 3PL WMS & Multi-Tenant Fulfillment Platform)  
> **Purpose:** Complete documentation of the technology stack, system architecture, engineering patterns, and folder structure used in this project—structured as a reusable blueprint for future production SaaS & enterprise projects.

---

## 1. Architecture Overview

This project uses a **Pragmatic Modular Monolith** inside a **TypeScript Monorepo**, paired with a **Decoupled Asynchronous Worker** and a **Unified Frontend App**.

### Why This Architecture?
- **Fast Development, Low Ops Overhead:** One API deployment (`apps/api`), one Web deployment (`apps/web`), and one Worker deployment (`apps/worker`).
- **Strict Domain Boundaries:** Backend code is split into isolated NestJS modules (`controller → service → repository`) so any module can later be extracted into a microservice if needed.
- **Type Safety End-to-End:** Shared enums, DTO types, and helpers live in `packages/*` and are consumed directly by `api`, `web`, and `worker`.
- **Non-Blocking Heavy Work:** PDF rendering, third-party API calls, and outbound webhooks run in a separate BullMQ worker process (`apps/worker`) so HTTP responses stay fast.

### High-Level System Diagram

```text
                      +-----------------------------------+
                      |      Caddy 2 Reverse Proxy        |
                      |   (Gzip/Zstd, Routing, Auto TLS)  |
                      +-----------------+-----------------+
                                        |
                 +----------------------+----------------------+
                 |                                             |
                 v :3000                                       v :4000
      +---------------------+                       +---------------------+
      |      apps/web       |                       |      apps/api       |
      |  Next.js 15 (App    |  === REST / JSON ===> |  NestJS 11 Modular  |
      |  Router) + React 19 |                       |      Monolith       |
      +---------------------+                       +----------+----------+
                                                               |
                                             +-----------------+-----------------+
                                             |                                   |
                                             v                                   v
                                    +-----------------+                 +-----------------+
                                    |  PostgreSQL 16  |                 |     Redis 7     |
                                    |  (Single DB,    |                 |  (AOF Enabled,  |
                                    |  Prisma ORM)    |                 |  BullMQ Queues) |
                                    +--------+--------+                 +--------+--------+
                                             ^                                   |
                                             |                                   v
                                             |                          +-----------------+
                                             +--------------------------|   apps/worker   |
                                                                        | Standalone Node |
                                                                        | BullMQ Workers  |
                                                                        | (PDF, Webhooks, |
                                                                        |  External APIs) |
                                                                        +-----------------+
```

---

## 2. Complete Technology Stack

### 2.1 Monorepo & Build Tooling
| Technology | Version | Role |
| :--- | :--- | :--- |
| **pnpm Workspaces** | `12.15.0` | Fast, disk-efficient package manager managing `apps/*` and `packages/*` |
| **Turborepo** | `^2.11.10` | Task orchestration (`build`, `dev`, `lint`, `test`) with dependency graph & caching |
| **TypeScript** | `^5.7.0` | Strict static typing across all apps and shared packages |
| **Node.js** | `22.x` (`@types/node ^22.13`) | JavaScript runtime for API, Web SSR, and Worker |

### 2.2 Backend API (`apps/api` — Port `4000`)
| Technology | Version | Role |
| :--- | :--- | :--- |
| **NestJS** | `^11.0.0` | Modular backend framework (`@nestjs/core`, `common`, `platform-express`, `config`) |
| **Express** | `^5.3.0` | Underlying HTTP server adapter |
| **Prisma ORM** | `^6.3.0` | Type-safe database schema, migrations, seeding, and PostgreSQL query builder |
| **PostgreSQL** (`pg`) | `16-alpine` / `pg ^8.13.1` | Primary relational database (ACID transactions, JSONB, row-level locking `FOR UPDATE`) |
| **Redis** (`ioredis`) | `7-alpine` / `ioredis ^5.4.2` | In-memory store backing BullMQ job queues & caching |
| **BullMQ** | `^5.41.0` (`@nestjs/bullmq ^11`) | Distributed job queue producer (API enqueues jobs; Worker consumes them) |
| **Passport & JWT** | `@nestjs/jwt ^11`, `passport-jwt ^4` | Stateless authentication & RBAC guards |
| **bcrypt** | `^5.1.1` | Password hashing |
| **class-validator & class-transformer** | `^0.14.1` / `^0.5.1` | Request DTO validation & automatic payload transformation |

### 2.3 Frontend Web (`apps/web` — Port `3000`)
| Technology | Version | Role |
| :--- | :--- | :--- |
| **Next.js** | `^15.1.7` | React framework using App Router (`src/app/`) |
| **React & React DOM** | `^19.0.0` | UI library |
| **Tailwind CSS** | `^3.4.17` (+ PostCSS & Autoprefixer) | Utility-first CSS styling |
| **TanStack React Query** | `^5.105.3` | Server state management, caching, background refetching, mutations |
| **MUI Material & MUI X Charts** | `^9.6.0` / `^9.18.1` (+ Emotion) | Production-grade charts & rich data visualization components |
| **Lucide React** | `^0.475.0` | Clean SVG icon library |
| **clsx & tailwind-merge** | `^2.1.1` / `^3.0.1` | Conditional class merging utility (`cn()`) |
| **Inter Variable Font** | `@fontsource-variable/inter ^5.3.0` | Self-hosted variable typography |
| **html5-qrcode** | `^2.3.8` | Hardware/camera barcode & QR scanning *(domain-specific, optional in other projects)* |

### 2.4 Standalone Background Worker (`apps/worker`)
| Technology | Version | Role |
| :--- | :--- | :--- |
| **BullMQ** | `^5.41.0` | Standalone queue consumers with per-queue concurrency controls |
| **ioredis** | `^5.4.2` | Redis connection client |
| **Prisma Client** | `^6.3.0` | Direct database read/write access during job execution |
| **Puppeteer** | `^24.2.1` | Headless Chrome HTML-to-PDF rendering (invoices, packing slips, reports) |
| **dotenv** | `^16.4.7` | Environment variable loading |

### 2.5 Shared Workspace Packages (`packages/*`)
| Package | Purpose |
| :--- | :--- |
| **`@<org>/contracts`** | Shared TypeScript interfaces, API payload contracts, and domain enums used by `api`, `web`, and `worker` |
| **`@<org>/shared`** | Framework-agnostic utility functions, constants, and formatting helpers |
| **`@<org>/ui`** | Shared reusable UI component primitives across web apps |
| **`@<org>/config`** | Shared `tsconfig.base.json` (and optional ESLint/Prettier base configs) |

### 2.6 Infrastructure & DevOps (`infra/` + Root)
| Technology | Version | Role |
| :--- | :--- | :--- |
| **Docker & Docker Compose** | Compose v2 | Local DB/Redis orchestration and production containerized services |
| **Caddy** | `2-alpine` | Reverse proxy (`/api/*` → `:4000`, `/*` → `:3000`), gzip/zstd compression, automatic HTTPS |
| **Custom Dockerfiles** | `Dockerfile.api`, `Dockerfile.web`, `Dockerfile.worker` | Separate container builds for each deployable unit |

---

## 3. Core Architectural & Engineering Patterns

Use these exact conventions when starting a new project with this blueprint:

### 3.1 Backend Module Pattern (`apps/api/src/modules/<domain>/`)
Every business domain is a self-contained NestJS module following a strict 3-layer flow:
```text
Request → Controller (Route, Auth/Role Guards, DTO Validation)
       → Service (Business Logic, Transactions, Queue Dispatch)
       → Repository / PrismaService (Database Queries)
```
- Register every new module in `apps/api/src/app.module.ts`.
- Keep cross-cutting concerns (`@CurrentUser`, guards, exception filters, logging interceptors) in `apps/api/src/common/`.

### 3.2 Multi-Tenancy Strategy (Shared Database, Tenant-Isolated)
- Single PostgreSQL database with a tenant key (e.g., `merchantId` or `tenantId`) on all tenant-owned tables.
- Always add composite indexes starting with the tenant key: `@@index([tenantId, status])`, `@@index([tenantId, createdAt])`.
- Always scope queries by the authenticated tenant context—never trust a tenant ID blindly from the request body.

### 3.3 Producer–Consumer Queue Separation
- **`apps/api` (`QueueModule`)** ONLY **enqueues** jobs (never runs heavy processors in the API process).
- **`apps/worker`** ONLY **consumes** jobs via dedicated BullMQ `Worker` instances (e.g., `jobs.pdf`, `jobs.webhooks`, `jobs.external`), each with its own concurrency setting and graceful `SIGINT`/`SIGTERM` shutdown.

### 3.4 API Security Baseline (`apps/api/src/main.ts` & `app.module.ts`)
- Global route prefix: `/api`
- Disabled `x-powered-by` header + defensive headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, production HSTS).
- Strict `ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })`.
- Explicit CORS origin allowlist + subdomain pattern.
- Raw body capture (`req.rawBody`) in Express JSON middleware for HMAC-SHA256 webhook signature verification.
- Global `RateLimitGuard` registered via `APP_GUARD`.
- API Key context middleware (`ApiKeyContextMiddleware`) for public/external REST integrations.

### 3.5 Frontend Organization (`apps/web/src/`)
- **`app/`**: Thin Next.js App Router pages and layouts only (minimal business logic).
- **`features/<domain>/`**: Domain-specific screens, workflows, forms, and tables (e.g., `admin/`, `merchant/`, `marketing/`, `shared/`).
- **`components/ui/`**: Pure, reusable design-system primitives (`Button`, `Badge`, `Card`, `Input`, `Modal`, `StatCard`).
- **`lib/`**: API fetch client (`lib/api/`), React Query hooks (`lib/hooks/`), global providers (`lib/providers/`), and `cn()` utility (`lib/utils.ts`).

---

## 4. Complete File & Folder Structure

### 4.1 Actual Project Structure (Fulfillio)

```text
Fulfillio/
├── apps/
│   ├── api/                                  # NestJS 11 Backend API (port 4000)
│   │   ├── prisma/
│   │   │   ├── migrations/                   # SQL migration history
│   │   │   ├── schema.prisma                 # Single source of truth DB schema
│   │   │   └── seed.ts                       # Database seeding script
│   │   ├── src/
│   │   │   ├── common/
│   │   │   │   ├── decorators/               # @CurrentUser, @Roles, etc.
│   │   │   │   ├── filters/                  # Global HTTP exception filters
│   │   │   │   ├── guards/                   # RateLimitGuard, RBAC/JWT guards
│   │   │   │   ├── interceptors/             # Logging / response formatting
│   │   │   │   └── utils/                    # Shared backend helpers
│   │   │   ├── config/                       # Typed env config (@nestjs/config)
│   │   │   ├── prisma/                       # Global PrismaModule & PrismaService
│   │   │   ├── modules/                      # Isolated domain modules
│   │   │   │   ├── auth/                     # JWT Auth, API Key Middleware, RBAC
│   │   │   │   ├── staff/                    # Internal staff management
│   │   │   │   ├── merchants/                # Tenant/Merchant onboarding & profiles
│   │   │   │   ├── warehouses/               # Warehouses, zones, racks, bins
│   │   │   │   ├── inventory/                # Stock tracking & atomic reservations
│   │   │   │   ├── inbound/                  # Receiving / ASN intake
│   │   │   │   ├── orders/                   # Order lifecycle & wave picking
│   │   │   │   ├── fulfillment/              # Pick-pack-ship orchestration
│   │   │   │   ├── packing/                  # Barcode verification at packing desk
│   │   │   │   ├── shipping/                 # Courier API adapters
│   │   │   │   ├── returns/                  # Reverse logistics
│   │   │   │   ├── memo-engine/              # Custom JSONB invoice/memo templates
│   │   │   │   ├── integrations/             # External webhooks (WooCommerce/Shopify)
│   │   │   │   ├── billing/                  # Fees, invoices & COD settlements
│   │   │   │   ├── notifications/            # Outbound webhooks & in-app alerts
│   │   │   │   └── queue/                    # BullMQ job producers ONLY
│   │   │   ├── app.module.ts                 # Root NestJS module wiring
│   │   │   └── main.ts                       # Bootstrap, security headers, CORS, pipes
│   │   └── package.json
│   │
│   ├── web/                                  # Next.js 15 Frontend (port 3000)
│   │   ├── src/
│   │   │   ├── app/                          # App Router pages & layouts
│   │   │   │   ├── admin/                    # Super-admin portal routes
│   │   │   │   ├── admin-login/              # Admin authentication
│   │   │   │   ├── merchant/                 # Tenant/Merchant portal routes
│   │   │   │   ├── login/                    # User/Merchant login
│   │   │   │   ├── wms/                      # Warehouse floor / packing station UI
│   │   │   │   ├── print/                    # Print-ready views
│   │   │   │   ├── docs/                     # Public API documentation pages
│   │   │   │   ├── globals.css               # Tailwind entry & global styles
│   │   │   │   ├── layout.tsx                # Root layout & providers
│   │   │   │   └── page.tsx                  # Marketing landing page
│   │   │   ├── components/
│   │   │   │   ├── ui/                       # Atomic design system primitives
│   │   │   │   ├── admin/                    # Admin-specific shared UI
│   │   │   │   └── billing/                  # Billing UI blocks
│   │   │   ├── features/                     # Feature modules by role/domain
│   │   │   │   ├── admin/
│   │   │   │   ├── merchant/
│   │   │   │   ├── wms/
│   │   │   │   ├── marketing/
│   │   │   │   ├── docs/
│   │   │   │   └── shared/
│   │   │   └── lib/
│   │   │       ├── api/                      # Typed HTTP client & endpoint helpers
│   │   │       ├── hooks/                    # Custom React Query hooks
│   │   │       ├── providers/                # QueryClient, Auth, Theme providers
│   │   │       └── utils.ts                  # cn() & formatting helpers
│   │   └── package.json
│   │
│   └── worker/                               # Standalone BullMQ Worker
│       ├── src/
│       │   ├── config/                       # Worker env & concurrency config
│       │   ├── db/                           # Standalone Prisma client lifecycle
│       │   ├── processors/                   # Queue job handlers (pdf, webhook, courier)
│       │   ├── templates/                    # HTML templates for Puppeteer PDFs
│       │   └── main.ts                       # Worker bootstrap & graceful shutdown
│       └── package.json
│
├── packages/
│   ├── contracts/                            # @fulfillio/contracts (Enums, DTO types)
│   │   └── src/index.ts
│   ├── shared/                               # @fulfillio/shared (Pure utilities)
│   │   └── src/index.ts
│   ├── ui/                                   # @fulfillio/ui (Cross-app UI primitives)
│   │   └── src/index.ts
│   └── config/                               # @fulfillio/config (tsconfig.base.json)
│       └── tsconfig.base.json
│
├── infra/
│   ├── docker/
│   │   ├── Dockerfile.api
│   │   ├── Dockerfile.web
│   │   └── Dockerfile.worker
│   └── caddy/
│       └── Caddyfile
│
├── scripts/
│   └── dev-bootstrap.js                      # Local dev startup checks/automation
├── docs/                                     # Architecture, specs & blueprints
├── Caddyfile                                 # Root reverse proxy config
├── docker-compose.yml                        # Postgres 16, Redis 7, Caddy, Worker
├── turbo.json                                # Turborepo build/dev/lint/test pipeline
├── pnpm-workspace.yaml                       # Workspace definition & native build allowlist
├── package.json                              # Root scripts (dev, build, db:*, docker:up)
├── .env.example                              # Environment variables template
└── GEMINI.md                                 # AI coding rules & quick navigation map
```

---

## 5. Reusable Starter Blueprint (For Any New Project)

When starting a brand-new SaaS project (replace `@myorg` with your project scope), copy this skeleton and core config files:

### 5.1 Generic Folder Skeleton
```text
<project-name>/
├── apps/
│   ├── api/                 # NestJS 11 + Prisma 6 + PostgreSQL + BullMQ Producer
│   │   ├── prisma/
│   │   └── src/
│   │       ├── common/      # decorators, filters, guards, interceptors, utils
│   │       ├── config/
│   │       ├── prisma/
│   │       └── modules/     # auth, users, tenants, billing, notifications, queue, <domains...>
│   ├── web/                 # Next.js 15 App Router + React 19 + Tailwind + React Query
│   │   └── src/
│   │       ├── app/
│   │       ├── components/ui/
│   │       ├── features/
│   │       └── lib/         # api, hooks, providers, utils
│   └── worker/              # Standalone BullMQ Worker (PDF, Emails, Webhooks, Sync)
│       └── src/
│           ├── config/
│           ├── db/
│           ├── processors/
│           └── main.ts
├── packages/
│   ├── contracts/           # @myorg/contracts
│   ├── shared/              # @myorg/shared
│   ├── ui/                  # @myorg/ui
│   └── config/              # @myorg/config (tsconfig.base.json)
├── infra/
│   ├── docker/              # Dockerfile.api, Dockerfile.web, Dockerfile.worker
│   └── caddy/               # Caddyfile
├── docs/
├── scripts/
├── docker-compose.yml
├── pnpm-workspace.yaml
├── turbo.json
├── package.json
└── .env.example
```

### 5.2 Essential Root Config Templates

#### `pnpm-workspace.yaml`
```yaml
packages:
  - 'apps/*'
  - 'packages/*'

allowBuilds:
  '@prisma/client': true
  '@prisma/engines': true
  bcrypt: true
  prisma: true
  puppeteer: true
```

#### `turbo.json`
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**", "!.next/cache/**"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    },
    "lint": {
      "dependsOn": ["^build"]
    },
    "test": {
      "dependsOn": ["^build"]
    }
  }
}
```

#### Root `package.json` Scripts
```json
{
  "name": "myorg-monorepo",
  "private": true,
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "test": "turbo run test",
    "docker:up": "docker compose up -d postgres redis",
    "db:push": "pnpm --filter=@myorg/api exec prisma db push",
    "db:generate": "pnpm --filter=@myorg/api exec prisma generate",
    "db:seed": "pnpm --filter=@myorg/api exec prisma db seed"
  },
  "devDependencies": {
    "turbo": "^2.11.10",
    "typescript": "^5.7.0"
  },
  "packageManager": "pnpm@12.15.0"
}
```

#### `packages/config/tsconfig.base.json`
```json
{
  "$schema": "https://json.schemastore.org/tsconfig",
  "display": "Default",
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "Node",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

### 5.3 Quick-Start Checklist for a New Project
1. Initialize root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, and `docker-compose.yml` (PostgreSQL 16 + Redis 7 + Caddy 2).
2. Create `packages/config`, `packages/contracts`, `packages/shared`, and `packages/ui`.
3. Bootstrap `apps/api` (NestJS 11 + Prisma 6 + `AuthModule` + `QueueModule` + security middleware in `main.ts`).
4. Bootstrap `apps/web` (Next.js 15 App Router + Tailwind CSS + TanStack Query + `components/ui/`).
5. Bootstrap `apps/worker` (Standalone BullMQ consumers + Prisma client + graceful shutdown).
6. Run `pnpm docker:up` → `pnpm db:push` → `pnpm db:generate` → `pnpm dev`.
