import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { InventoryRepository } from './inventory.repository';

function createBinTransferHarness() {
  let seq = 1;

  const locations: Array<{
    id: string;
    zone: string;
    aisle: string;
    rack: string;
    shelf: string;
    binCode: string;
    isDamaged: boolean;
  }> = [
    { id: 'loc-a1', zone: 'A', aisle: '01', rack: '01', shelf: '01', binCode: 'A-01-01', isDamaged: false },
    { id: 'loc-b2', zone: 'B', aisle: '02', rack: '01', shelf: '01', binCode: 'B-02-01', isDamaged: false },
    { id: 'loc-dmg', zone: 'D', aisle: '01', rack: '01', shelf: '01', binCode: 'DMG-01', isDamaged: true },
  ];

  const product = {
    id: 'prod-1',
    merchantId: 'merch-1',
    baseSku: 'SHIRT01',
    title: 'Oxford Shirt',
    status: 'STOCK_STORED',
    lifecycleStatus: 'ACTIVE',
  };

  const variants = [
    {
      id: 'var-1',
      productId: 'prod-1',
      sku: 'MC-101-SHIRT01-RED-M',
      title: 'Red / M',
      defaultBinCode: 'A-01-01',
    },
    {
      id: 'var-2',
      productId: 'prod-1',
      sku: 'MC-101-SHIRT01-BLUE-L',
      title: 'Blue / L',
      defaultBinCode: 'A-01-01',
    },
  ];

  let inventoryItems: Array<{
    id: string;
    variantId: string;
    locationId: string;
    quantityAvailable: number;
    quantityReserved: number;
    quantityDamaged: number;
    reorderPoint: number;
  }> = [
    // var-1 has TWO rows: one in old bin A-01-01 and one already in target bin B-02-01
    {
      id: 'inv-1',
      variantId: 'var-1',
      locationId: 'loc-a1',
      quantityAvailable: 10,
      quantityReserved: 2,
      quantityDamaged: 0,
      reorderPoint: 10,
    },
    {
      id: 'inv-2',
      variantId: 'var-1',
      locationId: 'loc-b2',
      quantityAvailable: 5,
      quantityReserved: 1,
      quantityDamaged: 0,
      reorderPoint: 15,
    },
    // var-1 also has a damaged-zone row that should stay untouched
    {
      id: 'inv-dmg',
      variantId: 'var-1',
      locationId: 'loc-dmg',
      quantityAvailable: 0,
      quantityReserved: 0,
      quantityDamaged: 3,
      reorderPoint: 10,
    },
    // var-2 has a single row in A-01-01
    {
      id: 'inv-3',
      variantId: 'var-2',
      locationId: 'loc-a1',
      quantityAvailable: 25,
      quantityReserved: 4,
      quantityDamaged: 0,
      reorderPoint: 10,
    },
  ];

  const auditLogs: Array<Record<string, any>> = [];

  const hydrateProduct = () => ({
    ...product,
    variants: variants.map((v) => ({
      ...v,
      inventoryItems: inventoryItems
        .filter((ii) => ii.variantId === v.id)
        .map((ii) => ({
          ...ii,
          location: locations.find((l) => l.id === ii.locationId) || null,
        })),
    })),
  });

  const prismaMock: any = {
    $executeRawUnsafe: async () => 1,
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(prismaMock),
    product: {
      findFirst: async ({ where }: any) => {
        const ors = where?.OR || [];
        const matches =
          where?.id === product.id ||
          ors.some((c: any) => c.id === product.id || c.baseSku === product.baseSku);
        return matches ? hydrateProduct() : null;
      },
      findUnique: async ({ where }: any) => (where?.id === product.id ? hydrateProduct() : null),
    },
    productVariant: {
      findFirst: async () => null,
      update: async ({ where, data }: any) => {
        const v = variants.find((item) => item.id === where.id);
        if (!v) throw new Error('Variant not found');
        Object.assign(v, data);
        return v;
      },
    },
    inventoryLocation: {
      upsert: async ({ where, create }: any) => {
        const existing = locations.find((l) => l.binCode === where.binCode);
        if (existing) return existing;
        const created = {
          id: `loc-new-${seq++}`,
          zone: create.zone,
          aisle: create.aisle,
          rack: create.rack,
          shelf: create.shelf,
          binCode: create.binCode,
          isDamaged: false,
        };
        locations.push(created);
        return created;
      },
    },
    inventoryItem: {
      deleteMany: async ({ where }: any) => {
        const ids: string[] = where?.id?.in || [];
        const before = inventoryItems.length;
        inventoryItems = inventoryItems.filter((ii) => !ids.includes(ii.id));
        return { count: before - inventoryItems.length };
      },
      update: async ({ where, data }: any) => {
        const item = inventoryItems.find((ii) => ii.id === where.id);
        if (!item) throw new Error('InventoryItem not found');
        // Enforce @@unique([variantId, locationId]) just like PostgreSQL
        if (data.locationId && data.locationId !== item.locationId) {
          const conflict = inventoryItems.find(
            (other) =>
              other.id !== item.id &&
              other.variantId === item.variantId &&
              other.locationId === data.locationId,
          );
          if (conflict) {
            throw new Error('P2002: Unique constraint failed on (variantId, locationId)');
          }
        }
        Object.assign(item, data);
        return item;
      },
      create: async ({ data }: any) => {
        const conflict = inventoryItems.find(
          (other) => other.variantId === data.variantId && other.locationId === data.locationId,
        );
        if (conflict) {
          throw new Error('P2002: Unique constraint failed on (variantId, locationId)');
        }
        const created = {
          id: `inv-new-${seq++}`,
          reorderPoint: 10,
          ...data,
        };
        inventoryItems.push(created);
        return created;
      },
    },
    inventoryAuditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
    },
  };

  const repo = new InventoryRepository(prismaMock);
  return {
    repo,
    getVariants: () => variants,
    getInventoryItems: () => inventoryItems,
    getLocations: () => locations,
    getAuditLogs: () => auditLogs,
  };
}

describe('InventoryRepository.transferProductBin', () => {
  it('consolidates duplicate/old bin inventory items into the target bin without unique constraint errors and preserves per-variant stock', async () => {
    const harness = createBinTransferHarness();

    await harness.repo.transferProductBin('prod-1', 'b-02-01', 'admin-1');

    // Both variants updated to B-02-01
    const variants = harness.getVariants();
    assert.equal(variants[0].defaultBinCode, 'B-02-01');
    assert.equal(variants[1].defaultBinCode, 'B-02-01');

    // var-1: consolidated inv-1 (10 avail, 2 res) + inv-2 (5 avail, 1 res) into single B-02-01 row, plus damaged row untouched
    const var1Items = harness.getInventoryItems().filter((ii) => ii.variantId === 'var-1');
    const var1Movable = var1Items.filter((ii) => ii.locationId !== 'loc-dmg');
    assert.equal(var1Movable.length, 1);
    assert.equal(var1Movable[0].locationId, 'loc-b2');
    assert.equal(var1Movable[0].quantityAvailable, 15);
    assert.equal(var1Movable[0].quantityReserved, 3);
    assert.equal(var1Movable[0].reorderPoint, 15);

    const var1Damaged = var1Items.filter((ii) => ii.locationId === 'loc-dmg');
    assert.equal(var1Damaged.length, 1);
    assert.equal(var1Damaged[0].quantityDamaged, 3);

    // var-2: moved from A-01-01 to B-02-01 preserving its exact own stock (25 avail, 4 res)
    const var2Items = harness.getInventoryItems().filter((ii) => ii.variantId === 'var-2');
    assert.equal(var2Items.length, 1);
    assert.equal(var2Items[0].locationId, 'loc-b2');
    assert.equal(var2Items[0].quantityAvailable, 25);
    assert.equal(var2Items[0].quantityReserved, 4);

    // Audit logs recorded with 0 stock delta
    const logs = harness.getAuditLogs();
    assert.equal(logs.length, 2);
    assert.equal(logs[0].quantityDelta, 0);
    assert.match(logs[0].notes, /B-02-01/);
  });

  it('creates a brand-new InventoryLocation when shifting to a previously unseen bin code', async () => {
    const harness = createBinTransferHarness();

    await harness.repo.transferProductBin('prod-1', 'C-05-03', 'admin-1');

    const newLoc = harness.getLocations().find((l) => l.binCode === 'C-05-03');
    assert.ok(newLoc, 'Target bin location C-05-03 should be created');

    const movableItems = harness.getInventoryItems().filter((ii) => ii.locationId !== 'loc-dmg');
    assert.equal(movableItems.length, 2);
    for (const item of movableItems) {
      assert.equal(item.locationId, newLoc!.id);
    }
  });

  it('rejects invalid placeholder bin codes', async () => {
    const harness = createBinTransferHarness();
    await assert.rejects(() => harness.repo.transferProductBin('prod-1', 'Pending Approval'));
    await assert.rejects(() => harness.repo.transferProductBin('prod-1', '   '));
  });
});
