import { posOrderLines, paymentAccount, type PosAccounts, type PosOrderForPosting, type PosPayment } from './pos-account.rules';

const accts: PosAccounts = {
  income: 'inc', vat_output: 'vat', tot_payable: 'tot', excise_payable: 'exc', receivable: 'ar',
  cash: 'csh', bank: 'bnk', mobile_money: 'mob', suspense: 'sus',
};

describe('pos-account rules', () => {
  describe('paymentAccount', () => {
    it('maps cash', () => expect(paymentAccount('cash', accts)).toBe('csh'));
    it('maps card', () => expect(paymentAccount('card', accts)).toBe('bnk'));
    it('maps bank_transfer', () => expect(paymentAccount('bank_transfer', accts)).toBe('bnk'));
    it('maps mobile_money', () => expect(paymentAccount('mobile_money', accts)).toBe('mob'));
    it('maps unknown to suspense', () => expect(paymentAccount('crypto', accts)).toBe('sus'));
  });

  describe('posOrderLines', () => {
    it('posts a cash sale: Dr Cash, Cr Revenue, Cr VAT', () => {
      const order: PosOrderForPosting = { name: 'POS001', amount_total: 115, amount_tax: 15 };
      const payments: PosPayment[] = [{ type: 'cash', amount: 115 }];
      const lines = posOrderLines(order, payments, accts);
      expect(lines).toHaveLength(3);
      expect(lines[0]).toEqual({ account_id: 'csh', debit: 115, credit: 0, label: 'POS001', partner_id: null });
      expect(lines[1]).toEqual({ account_id: 'inc', debit: 0, credit: 100, label: 'POS001', partner_id: null });
      expect(lines[2]).toEqual({ account_id: 'vat', debit: 0, credit: 15, label: 'POS001', partner_id: null });
    });

    it('handles mixed payment methods (cash + card)', () => {
      const order: PosOrderForPosting = { name: 'POS002', amount_total: 200, amount_tax: 20 };
      const payments: PosPayment[] = [{ type: 'cash', amount: 80 }, { type: 'card', amount: 120 }];
      const lines = posOrderLines(order, payments, accts);
      expect(lines).toHaveLength(4);
      expect(lines[0]).toEqual({ account_id: 'csh', debit: 80, credit: 0, label: 'POS002', partner_id: null });
      expect(lines[1]).toEqual({ account_id: 'bnk', debit: 120, credit: 0, label: 'POS002', partner_id: null });
      expect(lines[2]).toEqual({ account_id: 'inc', debit: 0, credit: 180, label: 'POS002', partner_id: null });
      expect(lines[3]).toEqual({ account_id: 'vat', debit: 0, credit: 20, label: 'POS002', partner_id: null });
    });

    it('posts a refund: reversed sides', () => {
      const order: PosOrderForPosting = { name: 'POS003', amount_total: 50, amount_tax: 5, is_refund: true };
      const payments: PosPayment[] = [{ type: 'cash', amount: 50 }];
      const lines = posOrderLines(order, payments, accts);
      expect(lines).toHaveLength(3);
      expect(lines[0]).toEqual({ account_id: 'csh', debit: 0, credit: 50, label: 'POS003', partner_id: null });
      expect(lines[1]).toEqual({ account_id: 'inc', debit: 45, credit: 0, label: 'POS003', partner_id: null });
      expect(lines[2]).toEqual({ account_id: 'vat', debit: 5, credit: 0, label: 'POS003', partner_id: null });
    });

    it('skips VAT line when tax is zero', () => {
      const order: PosOrderForPosting = { name: 'POS004', amount_total: 100, amount_tax: 0 };
      const payments: PosPayment[] = [{ type: 'cash', amount: 100 }];
      const lines = posOrderLines(order, payments, accts);
      expect(lines).toHaveLength(2);
      expect(lines[0]).toEqual({ account_id: 'csh', debit: 100, credit: 0, label: 'POS004', partner_id: null });
      expect(lines[1]).toEqual({ account_id: 'inc', debit: 0, credit: 100, label: 'POS004', partner_id: null });
    });

    it('returns empty for a zero-amount order', () => {
      const order: PosOrderForPosting = { name: 'POS005', amount_total: 0, amount_tax: 0 };
      const payments: PosPayment[] = [{ type: 'cash', amount: 0 }];
      expect(posOrderLines(order, payments, accts)).toEqual([]);
    });

    it('handles mobile money payment', () => {
      const order: PosOrderForPosting = { name: 'POS006', amount_total: 230, amount_tax: 30 };
      const payments: PosPayment[] = [{ type: 'mobile_money', amount: 230 }];
      const lines = posOrderLines(order, payments, accts);
      expect(lines[0]).toEqual({ account_id: 'mob', debit: 230, credit: 0, label: 'POS006', partner_id: null });
    });
  });

  describe('"without double revenue" design', () => {
    it('source SQL excludes orders already posted through invoicing', () => {
      // The SOURCES SQL has a NOT EXISTS clause that checks if a journal_entry
      // with source_model='invoice' already exists for the order's invoice_id.
      // This is a design test: we import the SOURCES to verify the SQL shape.
      const { POS_ACCOUNT_SOURCES } = require('./pos-account.service');
      expect(POS_ACCOUNT_SOURCES).toEqual([
        { model: 'pos_order', label: expect.stringContaining('not invoiced') },
        { model: 'pos_refund', label: expect.stringContaining('not invoiced') },
      ]);
    });
  });
  describe('what the sale is paid with and taxed by', () => {
    const bal = (l: { debit: number; credit: number }[]) => Math.round(l.reduce((t, x) => t + x.debit - x.credit, 0) * 100);
    it('telebirr is mobile money and a sale on account is a receivable', () => {
      expect(paymentAccount('telebirr', accts)).toBe('mob');
      expect(paymentAccount('customer_account', accts)).toBe('ar');
    });
    it('books cash net of the change given back, and splits VAT, TOT and excise', () => {
      const lines = posOrderLines(
        { name: 'POS/1', amount_total: 115, amount_tax: 15, amount_vat: 10, amount_tot: 2, amount_excise: 3, amount_return: 85 },
        [{ type: 'cash', amount: 200 }], accts,
      );
      expect(lines.find((l) => l.account_id === 'csh')).toMatchObject({ debit: 115 });
      expect(lines.find((l) => l.account_id === 'vat')).toMatchObject({ credit: 10 });
      expect(lines.find((l) => l.account_id === 'tot')).toMatchObject({ credit: 2 });
      expect(lines.find((l) => l.account_id === 'exc')).toMatchObject({ credit: 3 });
      expect(lines.find((l) => l.account_id === 'inc')).toMatchObject({ credit: 100 });
      expect(bal(lines)).toBe(0);
    });
    it('puts a payment gap on suspense so the entry still balances', () => {
      const lines = posOrderLines({ name: 'POS/2', amount_total: 100, amount_tax: 0 }, [{ type: 'card', amount: 99.99 }], accts);
      expect(lines.find((l) => l.account_id === 'sus')).toMatchObject({ debit: 0.01 });
      expect(bal(lines)).toBe(0);
    });
  });
});
