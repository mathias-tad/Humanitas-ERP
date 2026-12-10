import { describe, expect, it } from 'vitest';
import {
  formatKg, formatSignedQty, groupMovesByPackage, shipmentWeightLabel, lineStockShortage, locationSpecialBadge, sortMovesByLocation, transferDocumentTitle, transferHasBackorder, transferPrintOptions,
} from './useInventory';

describe('transfer print helpers', () => {
  it('picks bilingual titles and CANCELLED/DRAFT banners', () => {
    expect(transferDocumentTitle('delivery', 'done')).toEqual({
      am: 'የዕቃ ማስረከቢያ',
      en: 'Delivery Slip',
      label: 'የዕቃ ማስረከቢያ / Delivery Slip',
      banner: null,
    });
    expect(transferDocumentTitle('picking', 'draft').banner).toBe('DRAFT');
    expect(transferDocumentTitle('packing', 'cancelled')).toEqual({
      am: 'የማሸጊያ ዝርዝር',
      en: 'Packing Slip',
      label: 'የማሸጊያ ዝርዝር / Packing Slip',
      banner: 'CANCELLED',
    });
  });

  it('prints the backorder notice only when a backorder transfer exists', () => {
    expect(transferHasBackorder({ has_backorder: true })).toBe(true);
    expect(transferHasBackorder({ has_backorder: false })).toBe(false);
    expect(transferHasBackorder({})).toBe(false);
  });

  it('sorts picking lines by source location code then product name', () => {
    const sorted = sortMovesByLocation([
      { from_location_code: 'WH/B-02', product_name: 'Sugar', sku: 'S2' },
      { from_location_code: 'WH/A-01', product_name: 'Wheat', sku: 'W1' },
      { from_location_code: 'WH/A-01', product_name: 'Barley', sku: 'B1' },
    ]);
    expect(sorted.map((m) => `${m.from_location_code}:${m.product_name}`)).toEqual([
      'WH/A-01:Barley',
      'WH/A-01:Wheat',
      'WH/B-02:Sugar',
    ]);
  });

  it('groups moves by package and ignores unpackaged moves', () => {
    const groups = groupMovesByPackage([
      { package_id: 'pk1', package_name: 'PACK00001', package_weight: '12.5', product_name: 'Teff' },
      { package_id: null, package_name: null, product_name: 'Loose' },
      { result_package_id: 'pk1', result_package_name: 'PACK00001', result_package_weight: '12.5', product_name: 'Sugar' },
      { result_package_id: 'pk2', result_package_name: 'PACK00002', result_package_weight: null, product_name: 'Oil' },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ key: 'pk1', name: 'PACK00001', weight: 12.5 });
    expect(groups[0].moves).toHaveLength(2);
    expect(groups[1]).toMatchObject({ key: 'pk2', name: 'PACK00002', weight: null });
  });

  it('offers Delivery slip for outgoing, Picking list always, and Packing slip when packaged', () => {
    expect(transferPrintOptions({ transfer_type: 'receipt', moves: [] })).toEqual(['picking']);
    expect(transferPrintOptions({ transfer_type: 'delivery', moves: [{ package_name: 'PACK1' }] })).toEqual([
      'delivery', 'picking', 'packing',
    ]);
  });

  it('formats signed forecast quantities with + for incoming and - for outgoing', () => {
    expect(formatSignedQty(20)).toBe('+20');
    expect(formatSignedQty(-12.5)).toBe('-12.5');
    expect(formatSignedQty(0)).toBe('0');
  });

  it('computes line stock shortage against the chosen warehouse or all warehouses', () => {
    const forecast = {
      forecast: 18,
      warehouses: [
        { warehouse_id: 'wh1', forecast: 5 },
        { warehouse_id: 'wh2', forecast: 13 },
      ],
    };
    expect(lineStockShortage(10, forecast)).toBeNull();
    expect(lineStockShortage(20, forecast)).toEqual({ available: 18, short: 2 });
    expect(lineStockShortage(8, forecast, 'wh1')).toEqual({ available: 5, short: 3 });
    expect(lineStockShortage(4, forecast, 'wh1')).toBeNull();
    // A confirmed order's delivery is already in the forecast: 18 left after it means 20 were there for it.
    expect(lineStockShortage(20, forecast, null, true)).toBeNull();
    expect(lineStockShortage(20, { forecast: -3, warehouses: [] }, null, true)).toEqual({ available: 17, short: 3 });
  });

  it('labels staging and virtual locations with their special badge', () => {
    expect(locationSpecialBadge({ usage: 'internal', is_staging: true })).toBe('Staging · Not pickable');
    expect(locationSpecialBadge({ usage: 'inventory', is_staging: false })).toBe('Virtual · Adjustment');
    expect(locationSpecialBadge({ usage: 'scrap' })).toBe('Virtual · Scrap');
    expect(locationSpecialBadge({ usage: 'transit' })).toBe('Virtual · Transit');
    expect(locationSpecialBadge({ usage: 'internal', is_staging: false })).toBeNull();
  });
});

describe('shipment weight (featureslist §4)', () => {
  it('shows the total weight, or the known part when some products have none', () => {
    expect(shipmentWeightLabel({ quantity: 5, weight_kg: 1250.5, weight_known_kg: 1250.5, volume_m3: null, packages: 0 })).toBe('1,250.5 kg');
    expect(shipmentWeightLabel({ quantity: 5, weight_kg: null, weight_known_kg: 8, volume_m3: null, packages: 0 })).toBe('at least 8 kg (some products have no weight)');
    expect(shipmentWeightLabel({ quantity: 5, weight_kg: null, weight_known_kg: 0, volume_m3: null, packages: 0 })).toBeNull();
    expect(shipmentWeightLabel(undefined)).toBeNull();
    expect(formatKg('0.1234')).toBe('0.123');
  });
});
