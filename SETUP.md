# Fulfillio — Local Development Setup Guide

> **For any AI assistant or developer continuing this project**

## Project Overview
Fulfillio is a multi-tenant 3PL Warehouse Management System built as a **pnpm + Turborepo monorepo**.

```
apps/
  api/        → NestJS 11 backend (port 4000)
  web/        → Next.js 15 frontend (port 3000)
  worker/     → BullMQ background job processor
packages/
  contracts/  → Shared TypeScript types/enums (@fulfillio/contracts)
  shared/     → Shared domain utilities (@fulfillio/shared)
  ui/         → Shared UI components (@fulfillio/ui)
  config/     → Shared TypeScript configs (@fulfillio/config)
infra/
  docker/     → Dockerfiles for production
  caddy/      → Caddy reverse proxy config
```

---

## Prerequisites

```
Node.js >= 20
pnpm >= 10 (configured with pnpm@12.15.0 via corepack)
PostgreSQL 16 (local or Docker)
Redis 7 (local or Docker)
```

---

## Step 1 — Install Dependencies

```powershell
# From the project root:
pnpm install
```

---

## Step 2 — Environment Variables

Copy `.env.example` to `.env` and populate local values (never commit `.env`):

```powershell
Copy-Item .env.example .env
```

**Key variables in `.env` (see `.env.example` for full list):**
```env
PORT=4000
WEB_PORT=3000
NODE_ENV=development

POSTGRES_USER=fulfillio
POSTGRES_PASSWORD=REPLACE_WITH_LOCAL_DB_PASSWORD
POSTGRES_DB=fulfillio_db
DATABASE_URL="postgresql://fulfillio:REPLACE_WITH_LOCAL_DB_PASSWORD@localhost:5432/fulfillio_db?schema=public"

REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# Generate distinct >= 24-char secrets locally: openssl rand -hex 32
JWT_ACCESS_SECRET=REPLACE_WITH_GENERATED_ACCESS_SECRET
JWT_REFRESH_SECRET=REPLACE_WITH_GENERATED_REFRESH_SECRET
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d
STRICT_JWT_SECRETS=false

COURIER_ENCRYPTION_KEY=REPLACE_WITH_GENERATED_CIPHER_KEY
CORS_ORIGINS=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:4000/api
```

---

## Step 3 — Database Setup

### Option A: Docker (recommended)
```powershell
docker compose up -d db redis
```

### Option B: Local PostgreSQL
1. Create database: `CREATE DATABASE fulfillio_db;`
2. Ensure `DATABASE_URL` in `.env` matches your local credentials and port.

### Generate Prisma Client & Sync Schema:
```powershell
# Generate Prisma client
pnpm --filter=@fulfillio/api exec prisma generate

# Push schema to local dev DB
pnpm --filter=@fulfillio/api exec prisma db push

# Optional: seed local development data (non-production only)
pnpm --filter=@fulfillio/api exec prisma db seed
```

---

## Step 4 — Build Shared Packages First

```powershell
pnpm --filter=@fulfillio/contracts build
pnpm --filter=@fulfillio/shared build
```

---

## Step 5 — Run Development Servers

### Terminal 1 — API (NestJS on port 4000):
```powershell
pnpm --filter=@fulfillio/api start:dev
```

### Terminal 2 — Web (Next.js on port 3000):
```powershell
pnpm --filter=@fulfillio/web dev
```

### Terminal 3 — Worker (BullMQ, optional):
```powershell
pnpm --filter=@fulfillio/worker dev
```

---

## Step 6 — Access the Application

| URL | Description |
|-----|-------------|
| http://localhost:3000 | Home page |
| http://localhost:3000/docs | Public Merchant REST API & Webhook Docs |
| http://localhost:3000/login | Portal Login (Merchant / Admin / WMS Staff) |
| http://localhost:3000/admin | Admin Control Panel |
| http://localhost:3000/merchant | Merchant Portal + Custom Memo Designer |
| http://localhost:3000/wms | WMS Handheld Operator Portal |
| http://localhost:3000/wms/packing | Packing Station Scanner |
| http://localhost:4000/api/health | Backend API Healthcheck |

---

## Step 7 — Verification & Production Builds

```powershell
# Run API unit tests
pnpm --filter=@fulfillio/api test

# Typecheck & build packages
pnpm --filter=@fulfillio/contracts build
pnpm --filter=@fulfillio/shared build
pnpm --filter=@fulfillio/api build
pnpm --filter=@fulfillio/worker build

# Never run `next dev` and `next build` simultaneously
pnpm --filter=@fulfillio/web exec tsc --noEmit
pnpm --filter=@fulfillio/web build
```

---

## Architecture Notes

### Backend Module Structure (`apps/api/src/modules/`)
Each module follows: **controller → service → repository** pattern

| Module | Description |
|--------|-------------|
| `auth/` | JWT auth with refresh rotation, logout revocation, API key guard, RBAC |
| `merchants/` | Merchant profile, onboarding approval, KYC, webhooks |
| `warehouses/` | Warehouse zones, racks, and bin/shelf locations |
| `inventory/` | SKU catalog, stock levels, restock/return requests, atomic reservations |
| `inbound/` | Advance Shipping Notices (ASN), dock receiving, bin put-away |
| `orders/` | Order lifecycle state machine, wave picking, fraud check |
| `fulfillment/` | Order fulfillment workflow coordination |
| `packing/` | Barcode verification and thermal printing at packing station |
| `shipping/` | Courier API adapters (Steadfast, Pathao, RedX) and public tracking |
| `returns/` | Return intake, QC inspection, and restocking |
| `memo-engine/` | Custom invoice/label template engine |
| `integrations/` | WooCommerce product & order webhook ingestion |
| `billing/` | Storage/handling fees, earnings maturation, COD payout requests |
| `notifications/` | Outbound webhook dispatch & in-app alerts |
| `staff/` | Warehouse operator & staff management |
| `queue/` | BullMQ queue infrastructure (producers only) |

### Frontend Pages (`apps/web/src/app/`)
- `/` — Marketing landing page
- `/docs` — Public Merchant REST API & Webhooks portal
- `/login` — Role-aware authentication entry point
- `/admin` — Super Admin Control Panel
- `/merchant` — Merchant Portal + Custom Memo Designer
- `/wms` & `/wms/packing` — Warehouse Handheld & Packing Station UI

### Common Files (`apps/api/src/common/`)
- `decorators/current-user.decorator.ts` — Extract authenticated user
- `decorators/roles.decorator.ts` — Role-based route metadata
- `decorators/rate-limit.decorator.ts` — Per-route rate limit config
- `filters/http-exception.filter.ts` — Global error handler
- `interceptors/logging.interceptor.ts` — Request/response logger

---

## Prisma Schema Location
```
apps/api/prisma/schema.prisma
```

---

## Troubleshooting

### pnpm install fails
```powershell
pnpm store prune
pnpm install --force
```

### Prisma generate fails (no DB)
```powershell
pnpm --filter=@fulfillio/api exec prisma generate
```

### TypeScript check errors
```powershell
pnpm --filter=@fulfillio/api exec tsc --noEmit
pnpm --filter=@fulfillio/web exec tsc --noEmit
```

### Port already in use
```powershell
netstat -ano | findstr :4000
taskkill /PID <PID> /F
```

---

## Tech Stack Summary

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS |
| Backend | NestJS 11, TypeScript |
| Database | PostgreSQL 16 + Prisma ORM |
| Queue | Redis 7 + BullMQ |
| Monorepo | pnpm Workspaces + Turborepo |
| Auth | Short-lived JWT Access + Refresh Rotation + Scoped API Key |
| Infra | Docker + Reverse Proxy / Auto-TLS |

---

*Last updated: 2026-12-08*
