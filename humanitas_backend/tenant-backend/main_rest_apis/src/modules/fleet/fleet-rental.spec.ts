import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  calculateCharges, canTransition, formatContractNumber, isActiveBooking, isLicenceValid,
  FleetRentalService, type ChargeBreakdown, type RentalChargeInput, type RentalPeriod,
} from './fleet-rental.service';

// ── Fake connection (same pattern as purchasing.spec.ts) ────────────────────
type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = { query, calls, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)) };
  return conn;
}

const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const admin: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  return { service: new FleetRentalService(db, timeline), db, timeline };
}

const inserts = (conn: ReturnType<typeof fakeConn>, table: string) =>
  conn.calls.filter((c) => new RegExp(`INSERT INTO ${table}\\b`).test(c.sql)).map((c) => c.params);

// ── Pure function tests ─────────────────────────────────────────────────────

describe('Fleet Rental rules', () => {
  describe('Booking status transitions', () => {
    it('allows valid transitions', () => {
      expect(canTransition('draft', 'confirmed')).toBe(true);
      expect(canTransition('draft', 'cancelled')).toBe(true);
      expect(canTransition('confirmed', 'checked_out')).toBe(true);
      expect(canTransition('confirmed', 'cancelled')).toBe(true);
      expect(canTransition('checked_out', 'checked_in')).toBe(true);
      expect(canTransition('checked_in', 'completed')).toBe(true);
    });

    it('rejects invalid transitions', () => {
      expect(canTransition('draft', 'checked_out')).toBe(false);
      expect(canTransition('draft', 'completed')).toBe(false);
      expect(canTransition('checked_out', 'confirmed')).toBe(false);
      expect(canTransition('completed', 'draft')).toBe(false);
      expect(canTransition('cancelled', 'draft')).toBe(false);
      expect(canTransition('cancelled', 'confirmed')).toBe(false);
    });

    it('identifies active bookings that block availability', () => {
      expect(isActiveBooking('draft')).toBe(true);
      expect(isActiveBooking('confirmed')).toBe(true);
      expect(isActiveBooking('checked_out')).toBe(true);
      expect(isActiveBooking('checked_in')).toBe(true);
      expect(isActiveBooking('completed')).toBe(false);
      expect(isActiveBooking('cancelled')).toBe(false);
    });
  });

  describe('Contract number generation', () => {
    it('formats contract numbers as RC-YYYY-NNNN', () => {
      expect(formatContractNumber(2026, 1)).toBe('RC-2026-0001');
      expect(formatContractNumber(2026, 42)).toBe('RC-2026-0042');
      expect(formatContractNumber(2027, 9999)).toBe('RC-2027-9999');
      expect(formatContractNumber(2026, 10000)).toBe('RC-2026-10000');
    });
  });

  describe('Licence class validation', () => {
    const classMap: Record<string, string[]> = {
      car: ['B', 'C', 'D'],
      truck: ['C', 'D'],
      bus: ['D'],
      motorcycle: ['A'],
    };

    it('passes when driver has a matching class', () => {
      expect(isLicenceValid('car', ['B'], classMap)).toBe(true);
      expect(isLicenceValid('truck', ['C', 'B'], classMap)).toBe(true);
      expect(isLicenceValid('bus', ['D'], classMap)).toBe(true);
    });

    it('rejects when driver lacks the required class', () => {
      expect(isLicenceValid('truck', ['A', 'B'], classMap)).toBe(false);
      expect(isLicenceValid('bus', ['A', 'B', 'C'], classMap)).toBe(false);
      expect(isLicenceValid('motorcycle', ['B'], classMap)).toBe(false);
    });

    it('passes when no restriction is configured for the type', () => {
      expect(isLicenceValid('forklift', ['B'], classMap)).toBe(true);
      expect(isLicenceValid('unknown_type', [], classMap)).toBe(true);
    });
  });

  describe('Return charge calculation', () => {
    const baseInput: RentalChargeInput = {
      daily_rate: 500,
      included_km_per_day: 100,
      overage_rate_per_km: 10,
      late_surcharge: 1.5,
      fuel_price_per_litre: 70,
      kwh_price: 0,
      cleaning_fee: 200,
    };

    it('calculates standard 3-day rental correctly', () => {
      const period: RentalPeriod = {
        booked_days: 3,
        actual_days: 3,
        checkout_odometer: 10000,
        checkin_odometer: 10200,
        checkout_fuel_pct: 100,
        checkin_fuel_pct: 100,
        checkout_soc_pct: 0,
        checkin_soc_pct: 0,
        fuel_tank_litres: 60,
        battery_kwh: 0,
        deposit_paid: 0,
      };

      const charges = calculateCharges(baseInput, period, 0, 0, false);
      // Base: 500 * 3 = 1500
      expect(charges.base_rental).toBe(1500);
      expect(charges.extra_days).toBe(0);
      expect(charges.extra_days_amount).toBe(0);
      // 200 km driven, 300 included (3 * 100), no overage
      expect(charges.extra_km).toBe(0);
      expect(charges.extra_km_amount).toBe(0);
      expect(charges.missing_fuel_amount).toBe(0);
      expect(charges.total_due).toBe(1500);
    });

    it('calculates late return with extra km, missing fuel, and damage', () => {
      // Scenario from the task spec:
      // 3-day rental at 500 ETB/day, included 100km/day, overage 10 ETB/km
      // Actual: 4 days (late), 450km driven, fuel from 90% to 50%
      const period: RentalPeriod = {
        booked_days: 3,
        actual_days: 4,
        checkout_odometer: 10000,
        checkin_odometer: 10450,
        checkout_fuel_pct: 90,
        checkin_fuel_pct: 50,
        checkout_soc_pct: 0,
        checkin_soc_pct: 0,
        fuel_tank_litres: 60,
        battery_kwh: 0,
        deposit_paid: 500,
      };

      const charges = calculateCharges(baseInput, period, 0, 0, false);

      // Base: 500 * 3 = 1500
      expect(charges.base_rental).toBe(1500);

      // Extra days: 1 day late, at 500 * 1.5 = 750
      expect(charges.extra_days).toBe(1);
      expect(charges.extra_days_amount).toBe(750);

      // Extra km: 450 driven - 300 included (3 * 100) = 150 extra, at 10/km = 1500
      expect(charges.extra_km).toBe(150);
      expect(charges.extra_km_amount).toBe(1500);

      // Missing fuel: (90% - 50%) = 40% of 60L tank = 24L at 70/L = 1680
      expect(charges.missing_fuel_litres).toBe(24);
      expect(charges.missing_fuel_amount).toBe(1680);

      // Subtotal: 1500 + 750 + 1500 + 1680 = 5430
      expect(charges.subtotal).toBe(5430);

      // Deposit credit: min(500, 5430) = 500
      expect(charges.deposit_credit).toBe(500);

      // Total due: 5430 - 500 = 4930
      expect(charges.total_due).toBe(4930);
    });

    it('applies cleaning fee when flagged', () => {
      const period: RentalPeriod = {
        booked_days: 1, actual_days: 1,
        checkout_odometer: 0, checkin_odometer: 50,
        checkout_fuel_pct: 100, checkin_fuel_pct: 100,
        checkout_soc_pct: 0, checkin_soc_pct: 0,
        fuel_tank_litres: 50, battery_kwh: 0, deposit_paid: 0,
      };
      const charges = calculateCharges(baseInput, period, 0, 0, true);
      expect(charges.cleaning_amount).toBe(200);
      expect(charges.total_due).toBe(500 + 200); // base + cleaning
    });

    it('handles damage and fines', () => {
      const period: RentalPeriod = {
        booked_days: 1, actual_days: 1,
        checkout_odometer: 0, checkin_odometer: 50,
        checkout_fuel_pct: 100, checkin_fuel_pct: 100,
        checkout_soc_pct: 0, checkin_soc_pct: 0,
        fuel_tank_litres: 50, battery_kwh: 0, deposit_paid: 0,
      };
      const charges = calculateCharges(baseInput, period, 3000, 500, false);
      expect(charges.damage_amount).toBe(3000);
      expect(charges.fines_amount).toBe(500);
      expect(charges.total_due).toBe(500 + 3000 + 500); // base + damage + fines
    });

    it('caps deposit credit at subtotal', () => {
      const period: RentalPeriod = {
        booked_days: 1, actual_days: 1,
        checkout_odometer: 0, checkin_odometer: 0,
        checkout_fuel_pct: 100, checkin_fuel_pct: 100,
        checkout_soc_pct: 0, checkin_soc_pct: 0,
        fuel_tank_litres: 50, battery_kwh: 0, deposit_paid: 10000,
      };
      const charges = calculateCharges(baseInput, period, 0, 0, false);
      // subtotal = 500 (base only), deposit = 10000 but capped at 500
      expect(charges.deposit_credit).toBe(500);
      expect(charges.total_due).toBe(0);
    });

    it('handles EV missing charge (kWh)', () => {
      const evInput: RentalChargeInput = {
        ...baseInput,
        kwh_price: 5,
      };
      const period: RentalPeriod = {
        booked_days: 1, actual_days: 1,
        checkout_odometer: 0, checkin_odometer: 50,
        checkout_fuel_pct: 0, checkin_fuel_pct: 0,
        checkout_soc_pct: 100, checkin_soc_pct: 40,
        fuel_tank_litres: 0, battery_kwh: 80,
        deposit_paid: 0,
      };
      const charges = calculateCharges(evInput, period, 0, 0, false);
      // Missing charge: (100 - 40)% of 80 kWh = 48 kWh at 5/kWh = 240
      expect(charges.missing_charge_kwh).toBe(48);
      expect(charges.missing_charge_amount).toBe(240);
    });
  });
});

// ── Service integration tests ───────────────────────────────────────────────

describe('FleetRentalService', () => {
  const VEHICLE = { id: 'v1', name: 'Toyota Hilux', license_plate: 'AA-12345', class_id: 'cls1', vehicle_type: 'car', type_key: 'car',
    status: 'available', fuel_tank_litres: 60, battery_kwh: 0, company_id: 'c1', branch_id: null };
  const BOOKING = { id: 'b1', vehicle_id: 'v1', customer_id: 'cust1', class_id: 'cls1', start_date: '2026-12-10', end_date: '2026-12-13',
    status: 'draft', deposit_amount: 1000, deposit_paid: 0, company_id: 'c1', branch_id: null, contract_id: null };

  describe('checkAvailability', () => {
    it('returns available when no overlapping bookings exist', async () => {
      const conn = fakeConn([
        [/FROM fleet_rental_bookings/, () => []],
      ]);
      const { service } = build(conn);
      const result = await service.checkAvailability(conn, 'v1', '2026-12-15', '2026-12-18');
      expect(result.available).toBe(true);
      expect(result.conflicting_bookings).toEqual([]);
    });

    it('returns unavailable when overlapping bookings exist', async () => {
      const conn = fakeConn([
        [/FROM fleet_rental_bookings/, () => [{ id: 'b1', start_date: '2026-12-10', end_date: '2026-12-13', status: 'confirmed' }]],
      ]);
      const { service } = build(conn);
      const result = await service.checkAvailability(conn, 'v1', '2026-12-12', '2026-12-16');
      expect(result.available).toBe(false);
      expect(result.conflicting_bookings).toEqual(['b1']);
    });

    it('excludes the current booking when checking for edits', async () => {
      const conn = fakeConn([
        [/FROM fleet_rental_bookings/, (params: unknown[]) => {
          // Should have 4 params when excluding
          expect(params.length).toBe(4);
          expect(params[3]).toBe('b1');
          return [];
        }],
      ]);
      const { service } = build(conn);
      const result = await service.checkAvailability(conn, 'v1', '2026-12-10', '2026-12-13', 'b1');
      expect(result.available).toBe(true);
    });
  });

  describe('createBooking', () => {
    it('creates a booking in draft status when vehicle is available', async () => {
      const newBooking = { ...BOOKING, id: 'new-b1' };
      const conn = fakeConn([
        ...scope,
        [/FROM fleet_rental_bookings b[\s\S]*FOR UPDATE/m, () => []],
        [/INSERT INTO fleet_rental_bookings/, () => [newBooking]],
      ]);
      const { service } = build(conn);

      const booking = await service.createBooking(admin, {
        vehicle_id: 'v1', customer_id: 'cust1', start_date: '2026-12-15', end_date: '2026-12-18',
      });
      expect(booking.status).toBe('draft');
      expect(inserts(conn, 'fleet_rental_bookings').length).toBe(1);
    });

    it('rejects booking when vehicle is not available', async () => {
      const conn = fakeConn([
        ...scope,
        [/FROM fleet_rental_bookings b[\s\S]*FOR UPDATE/m, () => [{ id: 'existing', start_date: '2026-12-10', end_date: '2026-12-13', status: 'confirmed' }]],
      ]);
      const { service } = build(conn);

      await expect(service.createBooking(admin, {
        vehicle_id: 'v1', customer_id: 'cust1', start_date: '2026-12-10', end_date: '2026-12-13',
      })).rejects.toThrow('not available');
    });
  });

  describe('confirmBooking', () => {
    it('transitions booking from draft to confirmed', async () => {
      const confirmed = { ...BOOKING, status: 'confirmed' };
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM fleet_rental_bookings WHERE id = \$1 FOR UPDATE/, () => [BOOKING]],
        [/UPDATE fleet_rental_bookings SET status/, () => [confirmed]],
        // Re-check availability (multi-line SQL with FOR UPDATE)
        [/FROM fleet_rental_bookings b[\s\S]*FOR UPDATE/m, () => []],
      ]);
      const { service } = build(conn);

      const result = await service.confirmBooking(admin, 'b1');
      expect(result.status).toBe('confirmed');
    });

    it('rejects confirmation of a completed booking', async () => {
      const completed = { ...BOOKING, status: 'completed' };
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM fleet_rental_bookings WHERE id = \$1 FOR UPDATE/, () => [completed]],
      ]);
      const { service } = build(conn);

      await expect(service.confirmBooking(admin, 'b1')).rejects.toThrow("Cannot move booking");
    });
  });

  describe('cancelBooking', () => {
    it('transitions to cancelled with a reason', async () => {
      const cancelled = { ...BOOKING, status: 'cancelled' };
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM fleet_rental_bookings WHERE id = \$1 FOR UPDATE/, () => [BOOKING]],
        [/UPDATE fleet_rental_bookings SET status/, () => [cancelled]],
        [/UPDATE fleet_rental_bookings SET cancellation_reason/, () => [cancelled]],
      ]);
      const { service } = build(conn);

      const result = await service.cancelBooking(admin, 'b1', 'Customer changed plans');
      expect(result.status).toBe('cancelled');
      expect(result.cancellation_reason).toBe('Customer changed plans');
    });
  });

  describe('createContract', () => {
    it('generates sequential contract number and links to booking', async () => {
      const confirmedBooking = { ...BOOKING, status: 'confirmed' };
      const contract = {
        id: 'ct1', booking_id: 'b1', contract_number: 'RC-2026-0001',
        company_id: 'c1', branch_id: null,
      };
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM fleet_rental_bookings WHERE id = \$1$/, () => [confirmedBooking]],
        [/FROM fleet_rental_contracts\s+WHERE company_id IS NOT DISTINCT FROM/, () => [{ next: 1 }]],
        [/INSERT INTO fleet_rental_contracts/, () => [contract]],
        [/UPDATE fleet_rental_bookings SET contract_id/, () => []],
      ]);
      const { service } = build(conn);

      const result = await service.createContract(admin, 'b1', {});
      expect(result.contract_number).toBe('RC-2026-0001');
    });

    it('rejects contract creation for non-confirmed bookings', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM fleet_rental_bookings WHERE id = \$1$/, () => [BOOKING]], // draft
      ]);
      const { service } = build(conn);

      await expect(service.createContract(admin, 'b1', {})).rejects.toThrow('Only confirmed bookings');
    });
  });

  describe('verifyDriverLicence', () => {
    it('validates against the fleet settings licence class map', async () => {
      const conn = fakeConn([
        [/FROM fleet_vehicles/, () => [{ id: 'v1', company_id: null, type_key: 'truck' }]],
        [/FROM fleet_settings/, () => [{ key: 'licence_class_map', value: { car: ['B', 'C'], truck: ['C', 'D'] } }]],
      ]);
      const { service } = build(conn);

      const validResult = await service.verifyDriverLicence(conn, 'v1', ['C']);
      expect(validResult.valid).toBe(true);

      // Reset calls for new test
      const conn2 = fakeConn([
        [/FROM fleet_vehicles/, () => [{ id: 'v1', company_id: null, type_key: 'truck' }]],
        [/FROM fleet_settings/, () => [{ key: 'licence_class_map', value: { car: ['B', 'C'], truck: ['C', 'D'] } }]],
      ]);
      const invalidResult = await service.verifyDriverLicence(conn2, 'v1', ['A', 'B']);
      expect(invalidResult.valid).toBe(false);
      expect(invalidResult.required_classes).toEqual(['C', 'D']);
    });
  });
});
