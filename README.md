# 📦 Fulfillio — Enterprise 3PL Warehouse Management & Fulfillment Platform

[![Turborepo](https://img.shields.io/badge/Monorepo-Turborepo-ef4444?style=flat-square&logo=turborepo)](https://turbo.build/)
[![Next.js](https://img.shields.io/badge/Frontend-Next.js%2015-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![NestJS](https://img.shields.io/badge/Backend-NestJS%2011-ea2845?style=flat-square&logo=nestjs)](https://nestjs.com/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL%2016-336791?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Queue-Redis%207%20%2B%20BullMQ-dc382d?style=flat-square&logo=redis)](https://redis.io/)
[![Tailwind CSS](https://img.shields.io/badge/Styling-Tailwind%20CSS-38bdf8?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![License](https://img.shields.io/badge/License-Proprietary-blue?style=flat-square)]()

> **Website:** [fulfillio.online](https://fulfillio.online)  
> **Merchant API Docs:** [fulfillio.online/docs](https://fulfillio.online/docs)  
> **Target Audience:** Third-Party Logistics (3PL) Operators, D2C Brands, Resellers & E-Commerce Merchants.  
> **Platform Type:** Warehouse Management System (WMS) + 3PL Fulfillment Engine + Multi-Channel Integrations (WooCommerce/Shopify/REST).

---

## 🧭 Vision, Mission & Goals

### 🎯 Our Vision
To become the premier operating system for modern e-commerce logistics across emerging and high-growth markets, turning warehouse friction into automated, high-velocity order fulfillment.

### 🚀 Our Mission
To empower independent e-commerce merchants and 3PL warehouse operators with enterprise-grade warehousing technology: automated 2-part SKU intelligence, real-time stock reservation locks, custom thermal reseller memos, warehouse worker handheld workflows, and instant courier dispatch.

### 🏆 Core Strategic Goals
1. **Zero Stock Collision:** Atomic PostgreSQL transaction locks guaranteeing 100% reservation integrity under high-concurrency sales.
2. **Sub-60s Pick-Pack-Ship Cycle:** Streamlined handheld interface for warehouse operators to pick by shelf bins and verify items with barcode scanners.
3. **Reseller Brand Protection:** Built-in 4x6 thermal memo designer with custom merchant branding and separate inside-parcel personal gift notes.
4. **Transparent Financial Reconciliation:** Automated COD earnings tracking, return-window maturation, and payout settlement workflows.

---

## 🏗️ Architecture & Monorepo Topology

Fulfillio is architected as a **Pragmatic Modular Monolith** inside a `pnpm` + `Turborepo` workspace. This eliminates microservice network overhead while enforcing strict domain separation and shared type safety.

```mermaid
flowchart TD
    subgraph Clients["User Portals & Integrations"]
        Admin["Super Admin Portal\n(/admin)"]
        Merchant["Merchant Dashboard\n(/merchant)"]
        WMS["WMS & Packing Station\n(/wms, /wms/packing)"]
        Docs["Developer API Docs\n(/docs)"]
        StoreWebhooks["WooCommerce / Shopify / REST\n(Webhooks & API)"]
    end

    subgraph Gateway["Reverse Proxy & Gateway"]
        Caddy["Reverse Proxy / TLS Gateway\n(Ports 80, 443)"]
    end

    subgraph Backend["NestJS 11 Modular Monolith (:4000)"]
        Auth["Auth, JWT Rotation & API Keys"]
        Merchants["Merchants & KYC Module"]
        Inventory["Inventory & 2-Part SKU"]
        Inbound["Inbound Stock (ASN) Module"]
        Orders["Order State Machine & Fraud Shield"]
        Fulfillment["Pick, Pack & Staff Orchestration"]
        MemoEngine["Memo & Thermal Template Engine"]
        Shipping["Courier Adapters (Steadfast, Pathao, RedX)"]
        Returns["Returns & QC Restocking"]
        Billing["Billing, Earnings & COD Payouts"]
        Integrations["Storefront Integrations"]
    end

    subgraph Infrastructure["Data & Workers"]
        Postgres[("PostgreSQL 16\n(Multi-tenant Composite Indexes)")]
        Redis[("Redis 7 Cache & BullMQ")]
        WorkerQueue["Background Job Processor\n(@fulfillio/worker)"]
    end

    Clients --> Caddy
    Caddy --> Backend
    Backend --> Postgres
    Backend --> Redis
    Redis --> WorkerQueue
```

### 📂 Directory Map
```
Fulfillio/
├── apps/
│   ├── api/                   # NestJS 11 Core Backend API (Port 4000)
│   │   ├── prisma/            # Single PostgreSQL schema & migrations
│   │   └── src/modules/       # Domain modules (auth, merchants, inventory, inbound, orders, etc.)
│   ├── web/                   # Next.js 15 App Router Frontend (Port 3000)
│   │   ├── src/app/           # Routes: /, /docs, /login, /admin, /merchant, /wms, /wms/packing
│   │   ├── src/components/ui/ # Atomic UI library (Button, Card, Badge, Input, etc.)
│   │   └── src/features/      # Domain components (Memo designer, Docs portal, WMS, etc.)
│   └── worker/                # BullMQ Background Job Processors (PDFs, webhooks, courier sync)
├── packages/
│   ├── contracts/             # Shared TypeScript DTOs, Enums, Interfaces (@fulfillio/contracts)
│   ├── shared/                # Shared domain utilities (@fulfillio/shared)
│   ├── ui/                    # Monorepo shared React UI library (@fulfillio/ui)
│   └── config/                # Shared ESLint and TypeScript configs
├── docs/                      # Architecture specs & engineering blueprints
├── infra/                     # Dockerfiles & reverse proxy configuration
├── docker-compose.yml         # Local development database, Redis & Caddy stack
└── turbo.json                 # Turborepo task pipeline
```

---

## ⚡ Key Modules & Features Live in Codebase

| # | Module | Description & Capabilities | Portal Route |
|---|---|---|---|
| **01** | **Auth & RBAC** | Multi-role JWT authentication with refresh-token rotation, logout revocation, scoped API keys, and roles (`SUPER_ADMIN`, `MERCHANT`, `RESELLER`, `WAREHOUSE_OPERATOR`, `COURIER_AGENT`). | `/login` |
| **02** | **Merchant Identity** | Merchant profiles, onboarding approval, KYC & bank/mobile payout verification, and store ledger. | `/merchant` |
| **03** | **Products & 2-Part SKU** | Dynamic SKU formatting (`MC-XXX-PRODUCT-VAR`), EAN-13 barcodes, stock adjusters & thermal stickers. | `/merchant` |
| **04** | **Inbound Stock (ASN)** | Advance Shipping Notices, dock receiving counts (good vs. damaged), and shelf bin put-away. | `/merchant`, `/admin` |
| **05** | **Custom Memo Designer** | Branded reseller memo templates (`MEMO-DEFAULT`, custom codes) persisted in PostgreSQL with 4x6 thermal invoice compilation. | `/merchant` |
| **06** | **Orders & Fraud Shield** | Single/bulk (`POST /api/orders/bulk`) order ingestion, atomic stock reservation, separate `personalNote` (inside-parcel card) & `courierNote` (invoice/courier), and BD Courier Fraud Shield. | `/merchant`, `/admin` |
| **07** | **WMS & Packing Station** | Warehouse bin picking, barcode-verified packing, batch thermal slip printing, and courier handover. | `/wms`, `/wms/packing` |
| **08** | **Courier Shipping** | Multi-courier dispatch (Steadfast, Pathao, RedX), public tracking endpoint, webhook logs, and return recalls. | `/admin` |
| **09** | **Returns & QC** | Reverse logistics intake, QC inspection (`RESTOCKED_GOOD` vs. damaged quarantine), and stock recovery metrics. | `/admin`, `/merchant` |
| **10** | **Billing & COD Payouts** | Automated COD earnings breakdown, return-window maturation, claimable wallet balance, and bKash/Nagad/Bank payout requests. | `/admin`, `/merchant` |
| **11** | **Integrations & API Docs** | WooCommerce product/order ingestion (`X-Fulfillio-Api-Key`), outbound HMAC-SHA256 webhooks, and interactive developer portal. | `/docs` |

---

## 🚀 Quickstart for Team Members

Follow these steps to run the complete Fulfillio stack locally on your workstation.

### 1. Prerequisites
Ensure you have the following installed:
- **Node.js:** v20.0.0 or higher
- **pnpm:** v10+ (`corepack enable`)
- **Docker Desktop** (or local PostgreSQL 16+ & Redis 7+)

### 2. Clone the Repository
```bash
git clone https://github.com/Fulfillio-online/Fulfillio.git
cd Fulfillio
```

### 3. Install Workspace Dependencies
```bash
pnpm install
```

### 4. Setup Environment Variables
Create your local environment file from `.env.example` and populate strong random secrets:
```powershell
# Windows PowerShell
Copy-Item .env.example .env
```
```bash
# macOS / Linux
cp .env.example .env
```

Review `.env.example` and set local values for:
- `DATABASE_URL` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`
- `REDIS_HOST` / `REDIS_PORT` (and `REDIS_PASSWORD` / `REDIS_URL` if enabled)
- `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (generate distinct secrets with `openssl rand -hex 32`)
- `JWT_ACCESS_EXPIRY=15m` & `JWT_REFRESH_EXPIRY=7d`
- `COURIER_ENCRYPTION_KEY` (generate with `openssl rand -hex 32`)
- `CORS_ORIGINS=http://localhost:3000`
- `PORT=4000` & `NODE_ENV=development`

### 5. Launch Local Services (PostgreSQL & Redis)
```bash
docker compose up -d db redis
docker ps
```

### 6. Sync Database Schema & Generate Prisma Client
```bash
# Generate Prisma Client
pnpm --filter=@fulfillio/api exec prisma generate

# Sync schema to local database
pnpm --filter=@fulfillio/api exec prisma db push
```

### 7. Build Shared Packages
```bash
pnpm --filter=@fulfillio/contracts build
pnpm --filter=@fulfillio/shared build
```

### 8. Run the Application & Tests
```bash
# Run API (port 4000) and Web (port 3000) in separate terminals
pnpm --filter=@fulfillio/api start:dev
pnpm --filter=@fulfillio/web dev

# Optional: run background worker
pnpm --filter=@fulfillio/worker dev

# Run backend unit tests
pnpm --filter=@fulfillio/api test
```

---

## 🌐 Local Routes

| Screen / Endpoint | Local URL | Purpose |
|---|---|---|
| **Marketing Home** | [http://localhost:3000](http://localhost:3000) | Public landing page |
| **Developer API Docs** | [http://localhost:3000/docs](http://localhost:3000/docs) | Interactive REST & Webhook documentation |
| **Role Login** | [http://localhost:3000/login](http://localhost:3000/login) | Sign in for Merchant, Admin, or WMS Staff |
| **Merchant Dashboard** | [http://localhost:3000/merchant](http://localhost:3000/merchant) | Store catalog, orders, memos, payouts, API keys |
| **Super Admin Portal** | [http://localhost:3000/admin](http://localhost:3000/admin) | Warehouse operations, merchant approvals, finance |
| **WMS Handheld & Packing** | [http://localhost:3000/wms](http://localhost:3000/wms) / [`/wms/packing`](http://localhost:3000/wms/packing) | Shelf picking, barcode packing, courier handover |
| **NestJS REST API** | [http://localhost:4000/api](http://localhost:4000/api) | Backend API (`/api/health` for healthcheck) |

---

## 🛠️ Engineering Standards & Contributing Workflow

All developers must adhere to [`GEMINI.md`](./GEMINI.md) and [`CONTRIBUTING.md`](./CONTRIBUTING.md):

1. **Branching Strategy:**
   - Feature branches: `feat/<module-name>-<short-description>`
   - Bugfix branches: `fix/<module-name>-<issue-description>`
   - Docs branches: `docs/<short-description>`
2. **Commit Convention:**
   - Follow Conventional Commits: `feat:`, `fix:`, `docs:`, `refactor:`, `perf:`, `chore:`.
3. **Frontend Rules:**
   - **Never** run `next dev` and `next build` concurrently in the same directory (prevents chunk manifest corruption).
   - Use atomic components from `apps/web/src/components/ui/`.
4. **Backend Rules:**
   - Every multi-tenant entity must include `merchantId String` with `@@index([merchantId, ...])`, and tenant identity must always be resolved from verified auth context.
   - Inventory stock changes must use atomic PostgreSQL transactions with row-level locks.
   - Never commit real `.env` files, API keys, passwords, or private secrets.

---

## 🗺️ Roadmap & Milestones

- [x] **Phase 1: Foundation & Monorepo Scaffold** — Turborepo, NestJS 11, Next.js 15, Prisma schema.
- [x] **Phase 2: Core 3PL WMS Execution** — 2-part SKU generator, custom 4x6 memo designer, WMS pick-pack-ship & packing station.
- [x] **Phase 3: Financials, Couriers & Developer Docs** — COD settlement & payout workflows, Steadfast/Pathao/RedX adapters, public `/docs` portal & Postman export.
- [ ] **Phase 4: Official Plugin Distribution** — Official WordPress/WooCommerce plugin and Shopify App Store listing.
- [ ] **Phase 5: Automated Billing Disbursements** — Automated bKash/Nagad payout disbursement integration.

---

## 📄 License & Attribution

Copyright © 2026 **Fulfillio Technologies Ltd.** All rights reserved.  
Maintained by the **Fulfillio Core Engineering Team** ([@Fulfillio-online](https://github.com/Fulfillio-online)).
