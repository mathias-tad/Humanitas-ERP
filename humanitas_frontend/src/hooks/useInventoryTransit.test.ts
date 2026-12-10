import { describe, expect, it } from 'vitest';
import { daysLabel, normalizeTransferLookupCode, sortShipments, type TransitShipment } from './useInventoryTransit';

const row = (o: Partial<TransitShipment>): TransitShipment => ({
  id: 'x', name: 'WH/INT/00001', origin: null, previous_transfer_id: null, state: 'ready', from_warehouse_id: 'w1',
  from_warehouse_name: 'Addis', to_warehouse_id: 'w2', to_warehouse_name: 'Dire Dawa', shipped_at: null, days: 0, overdue: false,
  lines: 1, quantity: 1, ...o,
});

describe('in transit helpers', () => {
  it('says how long goods have been on the road', () => {
    expect(daysLabel(0)).toBe('Today');
    expect(daysLabel(1)).toBe('1 day');
    expect(daysLabel(9)).toBe('9 days');
    expect(daysLabel(null)).toBe('—');
  });

  it('puts overdue shipments first, then the longest on the road', () => {
    const sorted = sortShipments([
      row({ name: 'A', days: 2 }),
      row({ name: 'B', days: 10, overdue: true }),
      row({ name: 'C', days: 5 }),
      row({ name: 'D', days: 8, overdue: true }),
    ]);
    expect(sorted.map((r) => r.name)).toEqual(['B', 'D', 'C', 'A']);
  });

  it('trims scanned QR and reference codes', () => {
    expect(normalizeTransferLookupCode('  HTR:11111111-1111-1111-1111-111111111111 \n')).toBe('HTR:11111111-1111-1111-1111-111111111111');
    expect(normalizeTransferLookupCode(' WH/INT/00012 ')).toBe('WH/INT/00012');
  });
});
