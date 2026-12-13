import { BadRequestException, NotFoundException } from '@nestjs/common';
import { compareAlternatives, isOpenRfq } from './purchasing-alternatives.rules';
import { PurchaseAlternativesService } from './purchasing-alternatives.service';

const line = (product_id: string, quantity: number, unit_price: number, extra: Record<string, unknown> = {}) => ({
  product_id, product_name: product_id.toUpperCase(), name: product_id, quantity, unit_price, discount_percent: 0, pre_tax_value: quantity * unit_price,
  date_planned: '2026-12-20', ...extra,
});
const order = (id: string, vendor: string, lines: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  id, name: `P000${id}`, vendor_id: `v-${id}`, vendor_name: vendor, state: 'sent', currency: 'ETB',
  amount_untaxed: lines.reduce((s, l: any) => s + Number(l.pre_tax_value), 0), amount_total: 0, date_planned: '2026-12-20', lines, ...extra,
});

describe('alternative requests for quotation', () => {
  it('compares the same products across vendors and marks the best price and the cheapest complete request', () => {
    const r = compareAlternatives([
      order('1', 'Abay Trading', [line('cement', 100, 850), line('rebar', 50, 120)]),
      order('2', 'Tana Supply', [line('cement', 100, 820, { date_planned: '2026-12-18' }), line('rebar', 50, 130)], { date_planned: '2026-12-18' }),
      order('3', 'Lalibela Co', [line('cement', 100, 800)]),
    ] as any);
    const cement = r.rows.find((x) => x.productId === 'cement')!;
    expect(cement.cells['3']!.best).toBe(true);
    expect(cement.cells['1']!.best).toBe(false);
    const rebar = r.rows.find((x) => x.productId === 'rebar')!;
    expect(rebar.cells['1']!.best).toBe(true);
    expect(rebar.cells['3']).toBeNull(); // Lalibela did not offer rebar
    // Order 3 is cheapest but offers only cement; of the complete ones order 2 (88,500) beats order 1 (91,000).
    expect(r.orders.find((o) => o.orderId === '3')!.complete).toBe(false);
    expect(r.cheapestOrderId).toBe('2');
    expect(r.earliestOrderId).toBe('2');
  });

  it('uses the price after discount and adds up a product listed twice', () => {
    const r = compareAlternatives([
      order('1', 'A', [line('x', 10, 100, { discount_percent: 10, pre_tax_value: 900 }), line('x', 10, 100, { pre_tax_value: 1000 })]),
      order('2', 'B', [line('x', 20, 96, { pre_tax_value: 1920 })]),
    ] as any);
    const x = r.rows[0];
    expect(x.cells['1']).toEqual(expect.objectContaining({ quantity: 20, subtotal: 1900, netUnitPrice: 95 }));
    expect(x.cells['1']!.best).toBe(true);
    expect(x.cells['2']!.best).toBe(false);
    expect(isOpenRfq('to_approve')).toBe(true);
    expect(isOpenRfq('purchase')).toBe(false);
  });

  describe('service', () => {
    const ctx = { tenantId: 't1', user: { sub: 'u1' } } as any;
    let orders: Record<string, jest.Mock>;
    let conn: { query: jest.Mock };
    let service: PurchaseAlternativesService;
    let store: Record<string, any>;

    beforeEach(() => {
      store = {
        a: order('a', 'Abay', [line('cement', 100, 850)], { alternative_group_id: 'a' }),
        b: order('b', 'Tana', [line('cement', 100, 820)], { alternative_group_id: 'a' }),
        c: order('c', 'Other branch', [line('cement', 100, 700)], { alternative_group_id: 'a' }),
      };
      orders = {
        get: jest.fn(async (_c, id: string) => {
          if (id === 'c') throw new NotFoundException('not here');
          if (!store[id]) throw new NotFoundException('nope');
          return store[id];
        }),
        create: jest.fn(async (_c, dto) => { store.n = order('n', 'Lalibela', dto.lines.map((l: any) => line(l.product_id, l.quantity, 800)), { vendor_id: dto.vendor_id }); return store.n; }),
        confirm: jest.fn(async (_c, id: string) => ({ ...store[id], state: 'purchase' })),
        cancel: jest.fn(async (_c, id: string) => ({ ...store[id], state: 'cancel' })),
      };
      conn = { query: jest.fn(async (sql: string, params: unknown[] = []) => (sql.startsWith('SELECT id FROM purchase_orders') ? ['a', 'b', 'c'].filter((x) => x !== params[1]).map((id) => ({ id })) : [{ n: 2 }])) };
      service = new PurchaseAlternativesService({ getTenantConnectionById: jest.fn(async () => conn) } as any, orders as any, { record: jest.fn() } as any);
    });

    it('asks another vendor for the same products and puts both requests in one group', async () => {
      store.a.alternative_group_id = null;
      await service.create(ctx, 'a', { vendor_id: 'v-new' });
      expect(orders.create).toHaveBeenCalledWith(ctx, expect.objectContaining({ vendor_id: 'v-new', origin: 'P000a', lines: [{ product_id: 'cement', quantity: 100, discount_percent: 0 }] }));
      expect(conn.query).toHaveBeenCalledWith(expect.stringContaining('SET alternative_group_id = $1'), ['a', ['a', 'n']]);
      await expect(service.create(ctx, 'a', { vendor_id: 'v-a' })).rejects.toThrow(BadRequestException);
    });

    it('chooses one request: it is confirmed and the other visible open requests are cancelled', async () => {
      const res = await service.choose(ctx, 'b');
      expect(orders.confirm).toHaveBeenCalledWith(ctx, 'b');
      expect(orders.cancel).toHaveBeenCalledWith(ctx, 'a', { reason: "Another vendor's offer was chosen: P000b (Tana)" });
      expect(orders.cancel).toHaveBeenCalledTimes(1); // c is not visible to this user
      expect(res.cancelled).toEqual(['P000a']);
    });

    it('refuses to choose a confirmed order or one without alternatives', async () => {
      store.a.state = 'purchase';
      await expect(service.choose(ctx, 'a')).rejects.toThrow(BadRequestException);
      store.b.alternative_group_id = null;
      await expect(service.choose(ctx, 'b')).rejects.toThrow('has no alternatives');
    });
  });
});
