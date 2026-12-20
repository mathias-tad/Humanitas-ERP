import { hideBlindFigures, seesBlindFigures } from './pos-session.service';

describe('POS blind close', () => {
  const row = { id: 's1', blind_close: true, expected_balance: '1500.00', difference: '-10.00', closing_balance: '1490.00' };
  const cashier = { sub: 'u1', role: 'employee', permissions: ['close_pos_sessions'] } as never;
  const manager = { sub: 'u2', role: 'employee', permissions: ['view_pos_reports'] } as never;
  const owner = { sub: 'u3', role: 'owner', permissions: [] } as never;

  it('hides the expected cash and the difference from a cashier on a blind terminal', () => {
    const r = hideBlindFigures(row, cashier);
    expect(r.expected_balance).toBeNull();
    expect(r.difference).toBeNull();
    expect(r.closing_balance).toBe('1490.00');
  });

  it('shows them to report viewers and admins, and on terminals without blind close', () => {
    expect(hideBlindFigures(row, manager).expected_balance).toBe('1500.00');
    expect(hideBlindFigures(row, owner).difference).toBe('-10.00');
    expect(hideBlindFigures({ ...row, blind_close: false }, cashier).expected_balance).toBe('1500.00');
    expect(seesBlindFigures({ permissions: ['*'] } as never)).toBe(true);
    expect(hideBlindFigures(null, cashier)).toBeNull();
  });
});
