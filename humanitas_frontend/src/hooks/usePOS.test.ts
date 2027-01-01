import { describe, expect, it } from 'vitest';
import type {
  PosConfigInput, OpenSessionInput, CloseSessionInput, DenominationCount,
  PosDenomination, PosConfig,
} from './usePOS';
import { TERMINAL_TYPE_LABELS, PAYMENT_TYPE_LABELS, ORDER_TYPE_LABELS, posKeys } from './usePOS';

describe('POS types and constants', () => {
  it('terminal type labels are defined for all types', () => {
    expect(TERMINAL_TYPE_LABELS.retail).toBe('Retail');
    expect(TERMINAL_TYPE_LABELS.restaurant).toBe('Restaurant');
    expect(TERMINAL_TYPE_LABELS.bar).toBe('Bar / Café');
    expect(TERMINAL_TYPE_LABELS.grocery).toBe('Grocery');
  });

  it('payment type labels cover all payment types', () => {
    expect(PAYMENT_TYPE_LABELS.cash).toBe('Cash');
    expect(PAYMENT_TYPE_LABELS.card).toBe('Card');
    expect(PAYMENT_TYPE_LABELS.telebirr).toBe('Telebirr');
    expect(PAYMENT_TYPE_LABELS.bank_transfer).toBe('Bank Transfer');
    expect(PAYMENT_TYPE_LABELS.customer_account).toBe('Customer Account');
    expect(PAYMENT_TYPE_LABELS.other).toBe('Other');
  });

  it('order type labels are defined', () => {
    expect(ORDER_TYPE_LABELS.dine_in).toBe('Dine In');
    expect(ORDER_TYPE_LABELS.takeaway).toBe('Takeaway');
    expect(ORDER_TYPE_LABELS.delivery).toBe('Delivery');
  });
});

describe('POS v10 config inputs', () => {
  it('PosConfigInput accepts receipt_paper_size', () => {
    const input: PosConfigInput = {
      name: 'Main Terminal',
      receipt_paper_size: '80mm',
    };
    expect(input.receipt_paper_size).toBe('80mm');

    const input58: PosConfigInput = {
      name: 'Small Terminal',
      receipt_paper_size: '58mm',
    };
    expect(input58.receipt_paper_size).toBe('58mm');
  });

  it('PosConfigInput accepts blind_close', () => {
    const input: PosConfigInput = {
      name: 'Blind Close Terminal',
      blind_close: true,
    };
    expect(input.blind_close).toBe(true);
  });
});

describe('POS v10 session denomination inputs', () => {
  it('OpenSessionInput accepts opening_denominations', () => {
    const denoms: DenominationCount[] = [
      { label: 'ETB 200', value: 200, count: 2 },
      { label: 'ETB 100', value: 100, count: 5 },
      { label: 'ETB 50', value: 50, count: 3 },
    ];
    const input: OpenSessionInput = {
      config_id: 'cfg-1',
      opening_balance: 1050,
      opening_denominations: denoms,
    };
    expect(input.opening_denominations).toHaveLength(3);
    expect(input.opening_denominations![0].value).toBe(200);
    const total = denoms.reduce((s, d) => s + d.value * d.count, 0);
    expect(total).toBe(1050);
  });

  it('CloseSessionInput accepts closing_denominations', () => {
    const denoms: DenominationCount[] = [
      { label: 'ETB 200', value: 200, count: 10 },
      { label: 'ETB 100', value: 100, count: 8 },
      { label: 'ETB 10', value: 10, count: 15 },
    ];
    const input: CloseSessionInput = {
      closing_balance: 2950,
      closing_denominations: denoms,
    };
    expect(input.closing_denominations).toHaveLength(3);
    const total = denoms.reduce((s, d) => s + d.value * d.count, 0);
    expect(total).toBe(2950);
  });
});

describe('POS denomination types', () => {
  it('PosDenomination type has the expected shape', () => {
    const denom: PosDenomination = {
      id: 'd-1',
      currency_code: 'ETB',
      label: 'ETB 100',
      value: '100',
      is_coin: false,
      sort_order: 2,
    };
    expect(denom.currency_code).toBe('ETB');
    expect(denom.is_coin).toBe(false);
  });

  it('DenominationCount computes a total from value * count', () => {
    const counts: DenominationCount[] = [
      { label: 'ETB 200', value: 200, count: 1 },
      { label: 'ETB 100', value: 100, count: 3 },
      { label: 'ETB 0.25', value: 0.25, count: 4 },
    ];
    const total = counts.reduce((s, d) => s + d.value * d.count, 0);
    expect(total).toBe(501);
  });
});

describe('POS query keys', () => {
  it('posKeys covers all expected key factories', () => {
    expect(posKeys.configs).toBeDefined();
    expect(posKeys.sessions).toBeDefined();
    expect(posKeys.orders).toBeDefined();
    expect(posKeys.salesSummary).toBeDefined();
    expect(posKeys.zReports).toBeDefined();
    expect(posKeys.topProducts).toBeDefined();
  });
});

describe('POS Config interface v10 fields', () => {
  it('PosConfig has receipt_paper_size and blind_close', () => {
    const config: PosConfig = {
      id: 'cfg-1', name: 'Test', code: 'T1', terminal_type: 'retail',
      receipt_printer: null, cash_drawer: null, customer_display: null,
      branch_id: 'b1', branch_name: 'Main', warehouse_id: 'w1', warehouse_name: 'Main WH',
      company_id: 'c1', is_active: true, is_restaurant: false,
      receipt_header: null, receipt_footer: null, receipt_logo_url: null,
      allow_discount: true, max_discount_percent: '100',
      allow_price_override: true, allow_refunds: true,
      require_customer: false, iface_tax_included: true,
      receipt_prefix: 'POS', receipt_paper_size: '80mm', blind_close: false,
      payment_method_ids: [], payment_methods: [],
      current_session_id: null, current_session_state: null,
    };
    expect(config.receipt_paper_size).toBe('80mm');
    expect(config.blind_close).toBe(false);
  });
});
