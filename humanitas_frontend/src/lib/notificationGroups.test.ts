import { describe, expect, it } from 'vitest';
import { buildPreferenceGroups, preferenceDescription, preferenceLabel } from './notificationGroups';

const fixed = { 'Personal & Self-Service': ['leave_status_updates', 'payslip_ready'], 'Admin & System': ['announcement'] };

describe('buildPreferenceGroups', () => {
  it('keeps the fixed groups and adds module groups in server order', () => {
    const prefs = [
      { category: 'leave_status_updates' },
      { category: 'fleet_device_offline', group: 'Fleet' },
      { category: 'purchase_bill_due', group: 'Purchasing' },
      { category: 'fleet_critical_alarm', group: 'Fleet' },
      { category: 'mystery' },
    ];
    const seen = new Set(prefs.map((p) => p.category));
    const groups = buildPreferenceGroups(prefs, fixed, (c) => seen.has(c));
    expect(groups).toEqual([
      { name: 'Personal & Self-Service', categories: ['leave_status_updates'] },
      { name: 'Fleet', categories: ['fleet_device_offline', 'fleet_critical_alarm'] },
      { name: 'Purchasing', categories: ['purchase_bill_due'] },
      { name: 'Other', categories: ['mystery'] },
    ]);
  });

  it('leaves out categories the user may not see and empty groups', () => {
    const prefs = [{ category: 'fleet_device_offline', group: 'Fleet' }, { category: 'payslip_ready' }];
    expect(buildPreferenceGroups(prefs, fixed, (c) => c === 'payslip_ready')).toEqual([
      { name: 'Personal & Self-Service', categories: ['payslip_ready'] },
    ]);
  });

  it('never lists a fixed category twice', () => {
    const prefs = [{ category: 'announcement', group: 'Fleet' }];
    expect(buildPreferenceGroups(prefs, fixed, () => true).map((g) => g.name)).toEqual(['Personal & Self-Service', 'Admin & System']);
  });
});

describe('labels', () => {
  it('prefer the server label, then the app label, then the key', () => {
    expect(preferenceLabel('x_y', { category: 'x_y', label: 'Server' }, { x_y: 'App' })).toBe('Server');
    expect(preferenceLabel('x_y', { category: 'x_y' }, { x_y: 'App' })).toBe('App');
    expect(preferenceLabel('low_stock', undefined, {})).toBe('Low stock');
    expect(preferenceDescription('x', { category: 'x', description: 'D' }, { x: 'E' })).toBe('D');
    expect(preferenceDescription('x', undefined, {})).toBe('');
  });
});
