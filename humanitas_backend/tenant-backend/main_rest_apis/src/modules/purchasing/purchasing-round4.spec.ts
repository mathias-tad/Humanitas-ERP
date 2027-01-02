import 'reflect-metadata';
import {
  ALL_PURCHASE_PERMISSIONS,
  AGREEMENT_PERMISSIONS,
  VENDOR_SCORECARD_PERMISSIONS,
  PURCHASE_REPORTS_PERMISSIONS,
  PURCHASE_RETURN_PERMISSIONS,
  PURCHASE_ADMIN_ONLY_PERMISSIONS,
  PURCHASE_EMPLOYEE_PERMISSIONS,
  PURCHASE_MANAGER_PERMISSIONS,
} from './purchasing.permissions';
import {
  AGREEMENT_STATES, AGREEMENT_TYPES,
  AGREEMENT_STATE_LABELS, AGREEMENT_TYPE_LABELS,
} from './purchase-agreements.rules';
import {
  PURCHASE_RETURN_STATES, PURCHASE_RETURN_STATE_LABELS,
} from './purchase-returns.rules';

describe('Purchasing round 4 — permissions integrity', () => {
  it('agreement permissions are all registered', () => {
    const perms = Object.values(AGREEMENT_PERMISSIONS);
    expect(perms.length).toBe(7);
    for (const p of perms) expect(ALL_PURCHASE_PERMISSIONS).toContain(p);
  });

  it('vendor scorecard permissions are all registered', () => {
    const perms = Object.values(VENDOR_SCORECARD_PERMISSIONS);
    expect(perms.length).toBe(3);
    for (const p of perms) expect(ALL_PURCHASE_PERMISSIONS).toContain(p);
  });

  it('purchase reports permissions are all registered', () => {
    const perms = Object.values(PURCHASE_REPORTS_PERMISSIONS);
    expect(perms.length).toBe(2);
    for (const p of perms) expect(ALL_PURCHASE_PERMISSIONS).toContain(p);
  });

  it('purchase return permissions are all registered', () => {
    const perms = Object.values(PURCHASE_RETURN_PERMISSIONS);
    expect(perms.length).toBe(7);
    for (const p of perms) expect(ALL_PURCHASE_PERMISSIONS).toContain(p);
  });

  it('admin-only includes agreement delete and return delete', () => {
    expect(PURCHASE_ADMIN_ONLY_PERMISSIONS).toContain(AGREEMENT_PERMISSIONS.delete);
    expect(PURCHASE_ADMIN_ONLY_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.delete);
  });

  it('manager gets everything except admin-only', () => {
    for (const p of PURCHASE_ADMIN_ONLY_PERMISSIONS) {
      expect(PURCHASE_MANAGER_PERMISSIONS).not.toContain(p);
    }
    for (const p of PURCHASE_MANAGER_PERMISSIONS) {
      expect(ALL_PURCHASE_PERMISSIONS).toContain(p);
    }
  });

  it('buyer permissions include view for round 4 resources', () => {
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(AGREEMENT_PERMISSIONS.view);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(AGREEMENT_PERMISSIONS.export);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(VENDOR_SCORECARD_PERMISSIONS.view);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_REPORTS_PERMISSIONS.view);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.view);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.create);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.edit);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.export);
  });

  it('buyer cannot confirm or cancel agreements', () => {
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(AGREEMENT_PERMISSIONS.confirm);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(AGREEMENT_PERMISSIONS.cancel);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(AGREEMENT_PERMISSIONS.create);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(AGREEMENT_PERMISSIONS.edit);
  });

  it('no duplicate permissions in ALL_PURCHASE_PERMISSIONS', () => {
    const unique = new Set(ALL_PURCHASE_PERMISSIONS);
    expect(unique.size).toBe(ALL_PURCHASE_PERMISSIONS.length);
  });
});

describe('Purchasing round 4 — labels completeness', () => {
  it('agreement state labels cover all states', () => {
    for (const s of AGREEMENT_STATES) expect(AGREEMENT_STATE_LABELS[s]).toBeTruthy();
  });

  it('agreement type labels cover all types', () => {
    for (const t of AGREEMENT_TYPES) expect(AGREEMENT_TYPE_LABELS[t]).toBeTruthy();
  });

  it('return state labels cover all states', () => {
    for (const s of PURCHASE_RETURN_STATES) expect(PURCHASE_RETURN_STATE_LABELS[s]).toBeTruthy();
  });
});
