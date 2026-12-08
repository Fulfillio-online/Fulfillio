# Fulfillio — Architecture & Engineering Specification

## 1. High-Level System Architecture

Fulfillio is designed as a **Pragmatic Modular Monolith** with a single deployable backend API, an asynchronous background worker, a unified Next.js web application, and shared workspace contracts.

```
                      +-----------------------------+
                      |   Reverse Proxy / TLS       |
                      |   (HTTPS, Routing)          |
                      +--------------+--------------+
                                     |
              +----------------------+----------------------+
              |                                             |
              v :3000                                       v :4000
    +-------------------+                         +-------------------+
    |    apps/web       |                         |    apps/api       |
    |  Next.js 15 App   |  === REST / JSON ===>   |  NestJS Modular   |
    |  (Admin, Merchant,|                         |    Monolith       |
    |   WMS, Docs)      |                         +---------+---------+
    +-------------------+                                   |
                                              +-------------+-------------+
                                              |                           |
                                              v                           v
                                     +-----------------+         +-----------------+
                                     |  PostgreSQL 16  |         |     Redis 7     |
                                     |  Single DB      |         |  BullMQ Queues  |
                                     |  (Multi-tenant) |         +--------+--------+
                                     +-----------------+                  |
                                                                          v
                                                                 +-----------------+
                                                                 |   apps/worker   |
                                                                 |  BullMQ Worker  |
                                                                 |  (PDF, Webhooks)|
                                                                 +-----------------+
```

---

## 2. Directory Navigation Map

| Directory | Purpose | Primary Tech |
| :--- | :--- | :--- |
| `apps/api/src/modules/` | 16 backend modules (15 domain + `queue/`) | NestJS 11, TypeScript |
| `apps/api/src/common/` | Decorators, guards, HTTP filters, utilities | NestJS |
| `apps/api/src/config/` | Environment & typed configuration | `@nestjs/config` |
| `apps/api/prisma/` | Single source of truth database schema | Prisma ORM, PostgreSQL |
| `apps/web/src/app/` | Thin route handlers & layouts (`/`, `/docs`, `/admin`, `/merchant`, `/wms`) | Next.js 15 App Router |
| `apps/web/src/components/ui/` | Reusable design system primitives | React, Tailwind, Lucide |
| `apps/web/src/features/` | Complex domain widgets, API docs portal & views | React 19 |
| `apps/worker/src/` | Background workers (PDF generation, webhooks, courier sync) | BullMQ, ioredis |
| `packages/contracts/src/` | Shared enums, types, interfaces | TypeScript |
| `packages/shared/src/` | Shared domain utilities | TypeScript |
| `infra/` | Dockerfiles and reverse proxy configuration | Docker, Caddy |

---

## 3. Module Cheat Sheet (Where to edit?)

- **User login, JWT rotation, roles, or API keys:** `apps/api/src/modules/auth/`
- **Merchant onboarding, KYC, or approvals:** `apps/api/src/modules/merchants/`
- **Warehouse, zones, racks, bin codes:** `apps/api/src/modules/warehouses/`
- **Inventory levels, SKU reservations, restock/return requests:** `apps/api/src/modules/inventory/`
- **Inbound ASN shipments & dock receiving:** `apps/api/src/modules/inbound/`
- **Order creation, batch picking, wave pick algorithm:** `apps/api/src/modules/orders/`
- **Order fulfillment lifecycle & transitions:** `apps/api/src/modules/fulfillment/`
- **Barcode verification at packing desk:** `apps/api/src/modules/packing/`
- **Steadfast, Pathao, RedX courier dispatch & tracking:** `apps/api/src/modules/shipping/`
- **Returns & reverse logistics:** `apps/api/src/modules/returns/`
- **Custom invoice / memo template layout:** `apps/api/src/modules/memo-engine/`
- **WooCommerce / Shopify webhooks:** `apps/api/src/modules/integrations/`
- **COD settlement, earnings & payout workflows:** `apps/api/src/modules/billing/`
- **Webhook dispatch & in-app alerts:** `apps/api/src/modules/notifications/`
- **Warehouse staff & operator management:** `apps/api/src/modules/staff/`
- **Job scheduling & queue publishing:** `apps/api/src/modules/queue/`
