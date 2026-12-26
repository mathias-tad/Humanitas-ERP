import { describe, expect, it } from 'vitest';
import { freshTenant } from './AuthContext';

const saved = { id: 't1', slug: 'math', company_name: 'Math PLC', subscription_plan: 'pro', enabled_features: ['sales', 'pos'] };

describe('the company modules saved at login follow the server', () => {
  it('takes a module the admin added (E-invoicing) without signing in again', () => {
    const next = freshTenant(saved as never, { ...saved, enabled_features: ['sales', 'pos', 'einvoicing'] } as never);
    expect(next).not.toBe(saved);
    expect((next as { enabled_features: string[] }).enabled_features).toContain('einvoicing');
  });

  it('drops a module the admin removed', () => {
    const next = freshTenant(saved as never, { ...saved, enabled_features: ['sales'] } as never);
    expect((next as { enabled_features: string[] }).enabled_features).toEqual(['sales']);
  });

  it('keeps the same object when nothing changed, and ignores another company or no answer', () => {
    expect(freshTenant(saved as never, { ...saved } as never)).toBe(saved);
    expect(freshTenant(saved as never, { ...saved, id: 't2', enabled_features: ['*'] } as never)).toBe(saved);
    expect(freshTenant(saved as never, null)).toBe(saved);
    expect(freshTenant(saved as never, undefined)).toBe(saved);
  });
});
