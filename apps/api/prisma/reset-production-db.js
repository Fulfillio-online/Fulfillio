#!/usr/bin/env node
/**
 * Safe Production Database Reset Script (Plain Node.js — no ts-node required).
 *
 * Defaults to READ-ONLY `--dry-run` mode.
 * Pass `--confirm-fresh-production` explicitly to wipe all 28 operational tables
 * inside a single Prisma transaction while PRESERVING:
 *   - `users` where `role = 'SUPER_ADMIN'`
 *   - ALL `courier_integrations` rows
 *
 * Security guarantee: NEVER prints passwords, hashes, API keys, secrets, or encrypted credentials.
 */
'use strict';

const { PrismaClient } = require('@prisma/client');

const args = process.argv.slice(2);
const confirmWipe = args.includes('--confirm-fresh-production');
const mode = confirmWipe ? 'EXECUTE_FRESH_PRODUCTION_WIPE' : 'DRY_RUN';

// All 30 Prisma models mapped to their delegate name and SQL table name.
const ALL_MODELS = [
  { key: 'orderItem', table: 'order_items' },
  { key: 'orderStaffActivity', table: 'order_staff_activities' },
  { key: 'orderReturn', table: 'order_returns' },
  { key: 'fulfillment', table: 'fulfillments' },
  { key: 'orderEarning', table: 'order_earnings' },
  { key: 'settlement', table: 'settlements' },
  { key: 'payoutRequest', table: 'payout_requests' },
  { key: 'companyFinanceEntry', table: 'company_finance_entries' },
  { key: 'inboundShipmentItem', table: 'inbound_shipment_items' },
  { key: 'inboundShipment', table: 'inbound_shipments' },
  { key: 'inventoryAuditLog', table: 'inventory_audit_logs' },
  { key: 'inventoryTransaction', table: 'inventory_transactions' },
  { key: 'inventoryItem', table: 'inventory_items' },
  { key: 'inventoryLocation', table: 'inventory_locations' },
  { key: 'productApprovalRequest', table: 'product_approval_requests' },
  { key: 'productEditRequest', table: 'product_edit_requests' },
  { key: 'restockRequest', table: 'restock_requests' },
  { key: 'returnRequest', table: 'return_requests' },
  { key: 'order', table: 'orders' },
  { key: 'productVariant', table: 'product_variants' },
  { key: 'product', table: 'products' },
  { key: 'memoTemplate', table: 'memo_templates' },
  { key: 'merchantApiKey', table: 'merchant_api_keys' },
  { key: 'webhookDeliveryLog', table: 'webhook_delivery_logs' },
  { key: 'courierWebhookLog', table: 'courier_webhook_logs' },
  { key: 'activityLog', table: 'activity_logs' },
  { key: 'inAppNotification', table: 'in_app_notifications' },
  { key: 'user', table: 'users' },
  { key: 'merchant', table: 'merchants' },
  { key: 'courierIntegration', table: 'courier_integrations' },
];

// Strict FK deletion order respecting all onDelete: Restrict constraints in schema.prisma.
const DELETE_STEPS = [
  // 1. Order child records & earnings (orderEarning has Restrict on Order & Merchant)
  { label: 'step-1', key: 'orderItem', where: undefined },
  { label: 'step-1', key: 'orderStaffActivity', where: undefined },
  { label: 'step-1', key: 'orderReturn', where: undefined },
  { label: 'step-1', key: 'fulfillment', where: undefined },
  { label: 'step-1', key: 'orderEarning', where: undefined },
  // 2. Finance & payouts (settlement & payoutRequest have Restrict on Merchant)
  { label: 'step-2', key: 'settlement', where: undefined },
  { label: 'step-2', key: 'payoutRequest', where: undefined },
  { label: 'step-2', key: 'companyFinanceEntry', where: undefined },
  // 3. Inbound shipments (inboundShipmentItem has Restrict on ProductVariant)
  { label: 'step-3', key: 'inboundShipmentItem', where: undefined },
  { label: 'step-3', key: 'inboundShipment', where: undefined },
  // 4. Inventory (inventoryAuditLog has Restrict on Merchant; inventoryItem has Restrict on InventoryLocation)
  { label: 'step-4', key: 'inventoryAuditLog', where: undefined },
  { label: 'step-4', key: 'inventoryTransaction', where: undefined },
  { label: 'step-4', key: 'inventoryItem', where: undefined },
  { label: 'step-4', key: 'inventoryLocation', where: undefined },
  // 5. Product requests
  { label: 'step-5', key: 'productApprovalRequest', where: undefined },
  { label: 'step-5', key: 'productEditRequest', where: undefined },
  { label: 'step-5', key: 'restockRequest', where: undefined },
  { label: 'step-5', key: 'returnRequest', where: undefined },
  // 6. Orders
  { label: 'step-6', key: 'order', where: undefined },
  // 7. Catalog
  { label: 'step-7', key: 'productVariant', where: undefined },
  { label: 'step-7', key: 'product', where: undefined },
  // 8. Memo templates
  { label: 'step-8', key: 'memoTemplate', where: undefined },
  // 9. API keys & webhook logs
  { label: 'step-9', key: 'merchantApiKey', where: undefined },
  { label: 'step-9', key: 'webhookDeliveryLog', where: undefined },
  { label: 'step-9', key: 'courierWebhookLog', where: undefined },
  // 10. Logs & notifications
  { label: 'step-10', key: 'activityLog', where: undefined },
  { label: 'step-10', key: 'inAppNotification', where: undefined },
  // 11. Non-SUPER_ADMIN users (preserve SUPER_ADMIN rows)
  { label: 'step-11', key: 'user', where: { role: { not: 'SUPER_ADMIN' } } },
  // 12. Merchants
  { label: 'step-12', key: 'merchant', where: undefined },
];

async function collectSnapshot(client) {
  const counts = {};
  for (const m of ALL_MODELS) {
    if (!client[m.key] || typeof client[m.key].count !== 'function') {
      throw new Error(`Missing Prisma model delegate: ${m.key} (${m.table})`);
    }
    counts[m.key] = await client[m.key].count();
  }

  // Strictly safe selects — never fetch passwordHash, workerPin, API keys, secrets, or encryptedCredentials.
  const superAdmins = await client.user.findMany({
    where: { role: 'SUPER_ADMIN' },
    select: {
      email: true,
      isActive: true,
    },
    orderBy: { email: 'asc' },
  });

  const superAdminWithMerchantCount = await client.user.count({
    where: { role: 'SUPER_ADMIN', merchantId: { not: null } },
  });

  const courierIntegrations = await client.courierIntegration.findMany({
    select: {
      provider: true,
      displayName: true,
      status: true,
      isSandbox: true,
    },
    orderBy: { provider: 'asc' },
  });

  return {
    counts,
    superAdmins,
    superAdminWithMerchantCount,
    courierIntegrations,
  };
}

function printSnapshot(title, snapshot) {
  console.log(`\n=== ${title} ===`);
  console.log(`Model counts (${ALL_MODELS.length} models):`);
  for (const m of ALL_MODELS) {
    console.log(`  - ${m.key} (${m.table}): ${snapshot.counts[m.key]}`);
  }

  console.log(`\nPreserved SUPER_ADMIN users (count=${snapshot.superAdmins.length}):`);
  for (const admin of snapshot.superAdmins) {
    console.log(`  - email=${admin.email} | isActive=${admin.isActive}`);
  }
  if (snapshot.superAdminWithMerchantCount > 0) {
    console.log(
      `  ! WARNING: ${snapshot.superAdminWithMerchantCount} SUPER_ADMIN user(s) have a non-null merchantId (deleting merchants would cascade-delete them!).`,
    );
  }

  console.log(`\nPreserved courier_integrations (count=${snapshot.courierIntegrations.length}):`);
  for (const ci of snapshot.courierIntegrations) {
    console.log(
      `  - provider=${ci.provider} | displayName=${ci.displayName} | status=${ci.status} | isSandbox=${ci.isSandbox}`,
    );
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log('======================================================');
    console.log(`Fulfillio Production DB Reset — Mode: ${mode}`);
    console.log('======================================================');

    const before = await collectSnapshot(prisma);
    printSnapshot('BEFORE SNAPSHOT', before);

    if (!confirmWipe) {
      console.log('\n[DRY-RUN] No data was modified.');
      console.log(
        '[DRY-RUN] To execute the fresh production wipe, re-run with: --confirm-fresh-production',
      );
      return;
    }

    if (before.superAdmins.length < 1) {
      throw new Error(
        'Safety abort: No SUPER_ADMIN user exists in database before wipe. Refusing to proceed.',
      );
    }

    if (before.superAdminWithMerchantCount > 0) {
      throw new Error(
        `Safety abort: ${before.superAdminWithMerchantCount} SUPER_ADMIN user(s) have a non-null merchantId; deleting merchants would cascade-delete them. Unlink before wiping.`,
      );
    }

    console.log('\nExecuting fresh production wipe inside a single transaction (timeout: 60000ms)...');
    const deletedSummary = [];

    await prisma.$transaction(
      async (tx) => {
        for (const step of DELETE_STEPS) {
          const result = step.where
            ? await tx[step.key].deleteMany({ where: step.where })
            : await tx[step.key].deleteMany();
          deletedSummary.push({ label: step.label, key: step.key, count: result.count });
        }

        // Guarantee admin is never locked out before committing.
        const remainingSuperAdmins = await tx.user.count({
          where: { role: 'SUPER_ADMIN' },
        });
        if (remainingSuperAdmins < 1) {
          throw new Error(
            'Safety rollback: Fewer than 1 SUPER_ADMIN user would remain after wipe. Rolling back transaction!',
          );
        }
      },
      { timeout: 60000 },
    );

    console.log('\nTransaction committed. Deleted row counts by step:');
    for (const row of deletedSummary) {
      console.log(`  - [${row.label}] ${row.key}: deleted ${row.count}`);
    }

    const after = await collectSnapshot(prisma);
    printSnapshot('AFTER SNAPSHOT', after);

    console.log('\n✅ Fresh production database wipe completed safely.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Production DB reset failed:', err?.message || err);
  process.exit(1);
});
