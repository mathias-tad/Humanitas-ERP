import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';

type Row = Record<string, any>;

/**
 * Helpers shared across fleet rental logic.
 */
function returnedRows(result: any): any[] {
  if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') return result[0];
  return Array.isArray(result) ? result : [];
}

/** Round half-up once to 2 decimal places (rule 24.7, payroll/HR rounding). */
function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

// ── Booking status transitions ──────────────────────────────────────────────
const BOOKING_TRANSITIONS: Record<string, string[]> = {
  draft: ['confirmed', 'cancelled'],
  confirmed: ['checked_out', 'cancelled'],
  checked_out: ['checked_in'],
  checked_in: ['completed'],
  completed: [],
  cancelled: [],
};

export type BookingStatus = keyof typeof BOOKING_TRANSITIONS;

/** Whether a booking blocks the vehicle's availability. */
export function isActiveBooking(status: string): boolean {
  return ['draft', 'confirmed', 'checked_out', 'checked_in'].includes(status);
}

/** Validate a booking status transition. */
export function canTransition(from: string, to: string): boolean {
  return (BOOKING_TRANSITIONS[from] ?? []).includes(to);
}

// ── Contract number generation ──────────────────────────────────────────────
export function formatContractNumber(year: number, seq: number): string {
  return `RC-${year}-${String(seq).padStart(4, '0')}`;
}

// ── Charge calculation ──────────────────────────────────────────────────────
export interface RentalChargeInput {
  /** Base rental price per day. */
  daily_rate: number;
  /** Included km per day. */
  included_km_per_day: number;
  /** Overage rate per km. */
  overage_rate_per_km: number;
  /** Late surcharge multiplier (e.g. 1.5 = 150%). */
  late_surcharge: number;
  /** Fuel price per litre. */
  fuel_price_per_litre: number;
  /** kWh price for electric vehicles. */
  kwh_price: number;
  /** Cleaning fee. */
  cleaning_fee: number;
}

export interface RentalPeriod {
  booked_days: number;
  actual_days: number;
  checkout_odometer: number;
  checkin_odometer: number;
  checkout_fuel_pct: number;
  checkin_fuel_pct: number;
  checkout_soc_pct: number;
  checkin_soc_pct: number;
  fuel_tank_litres: number;
  battery_kwh: number;
  deposit_paid: number;
}

export interface ChargeBreakdown {
  base_rental: number;
  extra_days: number;
  extra_days_amount: number;
  extra_km: number;
  extra_km_amount: number;
  late_return_amount: number;
  missing_fuel_litres: number;
  missing_fuel_amount: number;
  missing_charge_kwh: number;
  missing_charge_amount: number;
  cleaning_amount: number;
  damage_amount: number;
  fines_amount: number;
  subtotal: number;
  deposit_credit: number;
  total_due: number;
}

/**
 * Calculate return charges for a rental booking (pure function, testable without DB).
 */
export function calculateCharges(
  input: RentalChargeInput,
  period: RentalPeriod,
  damageAmount: number,
  finesAmount: number,
  needsCleaning: boolean,
): ChargeBreakdown {
  const baseRental = round2(input.daily_rate * period.booked_days);

  // Extra days (late return)
  const extraDays = Math.max(0, period.actual_days - period.booked_days);
  const extraDaysAmount = round2(extraDays * input.daily_rate * input.late_surcharge);

  // Extra km
  const totalIncludedKm = input.included_km_per_day * period.booked_days;
  const actualKm = Math.max(0, period.checkin_odometer - period.checkout_odometer);
  const extraKm = Math.max(0, actualKm - totalIncludedKm);
  const extraKmAmount = round2(extraKm * input.overage_rate_per_km);

  // Late return surcharge (the extra_days_amount already includes the surcharge)
  const lateReturnAmount = extraDaysAmount;

  // Missing fuel
  const missingFuelPct = Math.max(0, period.checkout_fuel_pct - period.checkin_fuel_pct);
  const missingFuelLitres = round2(missingFuelPct / 100 * period.fuel_tank_litres);
  const missingFuelAmount = round2(missingFuelLitres * input.fuel_price_per_litre);

  // Missing charge (EV)
  const missingChargePct = Math.max(0, period.checkout_soc_pct - period.checkin_soc_pct);
  const missingChargeKwh = round2(missingChargePct / 100 * period.battery_kwh);
  const missingChargeAmount = round2(missingChargeKwh * input.kwh_price);

  // Cleaning
  const cleaningAmount = needsCleaning ? round2(input.cleaning_fee) : 0;

  // Damage & fines
  const damage = round2(damageAmount);
  const fines = round2(finesAmount);

  const subtotal = round2(
    baseRental + extraDaysAmount + extraKmAmount + missingFuelAmount +
    missingChargeAmount + cleaningAmount + damage + fines,
  );
  const depositCredit = round2(Math.min(period.deposit_paid, subtotal));
  const totalDue = round2(subtotal - depositCredit);

  return {
    base_rental: baseRental,
    extra_days: extraDays,
    extra_days_amount: extraDaysAmount,
    extra_km: extraKm,
    extra_km_amount: extraKmAmount,
    late_return_amount: lateReturnAmount,
    missing_fuel_litres: missingFuelLitres,
    missing_fuel_amount: missingFuelAmount,
    missing_charge_kwh: missingChargeKwh,
    missing_charge_amount: missingChargeAmount,
    cleaning_amount: cleaningAmount,
    damage_amount: damage,
    fines_amount: fines,
    subtotal,
    deposit_credit: depositCredit,
    total_due: totalDue,
  };
}

// ── Licence class validation ────────────────────────────────────────────────

/**
 * Check whether a driver's licence class allows them to drive a vehicle type.
 * The allowed-classes map comes from fleet_settings (configurable per tenant).
 */
export function isLicenceValid(
  vehicleTypeKey: string,
  driverLicenceClasses: string[],
  allowedClassesMap: Record<string, string[]>,
): boolean {
  const allowed = allowedClassesMap[vehicleTypeKey];
  if (!allowed || allowed.length === 0) return true; // no restriction configured
  return driverLicenceClasses.some((lc) => allowed.includes(lc));
}

// ── Service ─────────────────────────────────────────────────────────────────

@Injectable()
export class FleetRentalService {
  private readonly logger = new Logger(FleetRentalService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    @Optional() private readonly timeline?: ActivityTimelineService,
  ) {}

  /** Fleet settings as one object: company rows override the shared (company-less) rows. */
  private async settingsFor(conn: Queryable, companyId: string | null): Promise<Row> {
    const rows: Row[] = await conn.query(
      `SELECT key, value FROM fleet_settings WHERE company_id IS NULL OR company_id = $1 ORDER BY company_id NULLS FIRST`,
      [companyId],
    );
    const out: Row = {};
    for (const r of rows) {
      const v = r.value as unknown;
      out[String(r.key)] = v && typeof v === 'object' && !Array.isArray(v) && 'value' in (v as Row) ? (v as Row).value : v;
    }
    return out;
  }

  private record(ctx: CatalogContext, entityId: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note', summary: string, payload?: Row) {
    return this.timeline?.record(ctx.tenantId, {
      entityType: 'fleet_rental_booking', entityId, eventType, moduleKey: 'fleet', summary, payload,
      actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  async open(ctx: CatalogContext): Promise<{ conn: Queryable; scope: CompanyScope }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── Availability ────────────────────────────────────────────────────────────

  /**
   * Check whether a vehicle is available for a given period. Uses SELECT ... FOR UPDATE
   * on the booking rows to prevent race conditions on concurrent booking attempts.
   */
  async checkAvailability(
    conn: Queryable,
    vehicleId: string,
    startDate: string,
    endDate: string,
    excludeBookingId?: string,
  ): Promise<{ available: boolean; conflicting_bookings: string[] }> {
    const params: unknown[] = [vehicleId, startDate, endDate];
    let excludeClause = '';
    if (excludeBookingId) {
      excludeClause = ' AND b.id <> $4';
      params.push(excludeBookingId);
    }

    // Lock overlapping active bookings to prevent race conditions.
    // A booking overlaps when its period (including buffer_hours) intersects with the requested period.
    const rows: Row[] = await conn.query(
      `SELECT b.id, b.start_date, b.end_date, b.status
         FROM fleet_rental_bookings b
        WHERE b.vehicle_id = $1
          AND b.status NOT IN ('cancelled', 'completed')
          AND b.start_date < $3::date + INTERVAL '1 day'
          AND b.end_date > $2::date
          ${excludeClause}
        FOR UPDATE`,
      params,
    );

    return {
      available: rows.length === 0,
      conflicting_bookings: rows.map((r) => String(r.id)),
    };
  }

  /**
   * Find vehicles in a given class that are available for a date range.
   */
  async getAvailableVehicles(
    conn: Queryable,
    classId: string,
    startDate: string,
    endDate: string,
    scope: CompanyScope,
  ): Promise<Row[]> {
    const params: unknown[] = [classId, startDate, endDate];
    const filter = companyFilter(scope, 'v', params.length + 1);
    const scopeClause = filter ? ` AND ${filter.sql}` : '';
    if (filter) params.push(filter.param);

    const rows: Row[] = await conn.query(
      // A class covers the vehicles of its vehicle type; a vehicle is free when no open booking overlaps.
      `SELECT v.id, v.plate, v.make, v.model, v.plate AS license_plate,
              concat_ws(' ', v.make, v.model) AS name, c.id AS class_id, v.status
         FROM fleet_vehicles v
         JOIN fleet_rental_classes c ON c.id = $1 AND c.vehicle_type_id = v.type_id
        WHERE v.status = 'active'
          ${scopeClause}
          AND NOT EXISTS (
            SELECT 1 FROM fleet_rental_bookings b
             WHERE b.vehicle_id = v.id
               AND b.status NOT IN ('cancelled', 'completed')
               AND b.start_date < $3::date + INTERVAL '1 day'
               AND b.end_date > $2::date
          )
        ORDER BY v.plate`,
      params,
    );
    return rows;
  }

  // ── Booking CRUD ────────────────────────────────────────────────────────────

  async createBooking(ctx: CatalogContext, dto: {
    vehicle_id: string;
    customer_id: string;
    start_date: string;
    end_date: string;
    class_id?: string;
    notes?: string;
    deposit_amount?: number;
    company_id?: string;
    branch_id?: string;
  }): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    // Company/branch scoping
    const companyId = dto.company_id ?? defaultRecordCompany(scope);
    const branchId = dto.branch_id ?? defaultRecordBranch(scope);
    if (companyId) assertCompanyAssignable(scope, companyId);
    if (branchId) assertBranchAssignable(scope, branchId);

    // Check availability (with row lock)
    const avail = await this.checkAvailability(conn, dto.vehicle_id, dto.start_date, dto.end_date);
    if (!avail.available) {
      throw new BadRequestException('Vehicle is not available for the requested period');
    }

    const result = await conn.query(
      `INSERT INTO fleet_rental_bookings
         (vehicle_id, customer_id, class_id, start_date, end_date, status, notes, deposit_amount,
          company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, 'draft', $6, $7, $8, $9, $10)
       RETURNING *`,
      [dto.vehicle_id, dto.customer_id, dto.class_id ?? null, dto.start_date, dto.end_date,
       dto.notes ?? null, dto.deposit_amount ?? 0, companyId, branchId, ctx.user?.sub ?? null],
    );
    const booking = returnedRows(result)[0];
    if (!booking) throw new BadRequestException('Failed to create booking');

    await this.record(ctx, booking.id, 'created', 'Rental booking created in draft status');
    return booking;
  }

  async getBooking(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [id]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) {
      throw new NotFoundException('Booking not found');
    }
    return booking;
  }

  private async transitionBooking(conn: Queryable, id: string, newStatus: BookingStatus, userId: string | null): Promise<Row> {
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1 FOR UPDATE`, [id]);
    if (!booking) throw new NotFoundException('Booking not found');
    if (!canTransition(booking.status, newStatus)) {
      throw new BadRequestException(`Cannot move booking from '${booking.status}' to '${newStatus}'`);
    }
    const [updated] = returnedRows(await conn.query(
      `UPDATE fleet_rental_bookings SET status = $1, updated_at = now(), updated_by = $2 WHERE id = $3 RETURNING *`,
      [newStatus, userId, id],
    ));
    return updated;
  }

  // ── Confirm ─────────────────────────────────────────────────────────────────

  async confirmBooking(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const booking = await this.transitionBooking(conn, id, 'confirmed', ctx.user?.sub ?? null);
    if (!isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    // Re-check availability to prevent double-booking
    const avail = await this.checkAvailability(conn, booking.vehicle_id, booking.start_date, booking.end_date, id);
    if (!avail.available) {
      // Rollback to draft
      await conn.query(`UPDATE fleet_rental_bookings SET status = 'draft', updated_at = now() WHERE id = $1`, [id]);
      throw new BadRequestException('Vehicle is no longer available for the requested period');
    }

    await this.record(ctx, id, 'stage_changed', 'Booking confirmed', { from: 'draft', to: 'confirmed' });
    return booking;
  }

  // ── Cancel ──────────────────────────────────────────────────────────────────

  async cancelBooking(ctx: CatalogContext, id: string, reason?: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const booking = await this.transitionBooking(conn, id, 'cancelled', ctx.user?.sub ?? null);
    if (!isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    if (reason) {
      await conn.query(
        `UPDATE fleet_rental_bookings SET cancellation_reason = $1 WHERE id = $2`,
        [reason, id],
      );
    }

    await this.record(ctx, id, 'stage_changed', `Booking cancelled${reason ? `: ${reason}` : ''}`, { from: booking.status, to: 'cancelled' });
    return { ...booking, status: 'cancelled', cancellation_reason: reason ?? null };
  }

  // ── Contract ────────────────────────────────────────────────────────────────

  /**
   * Generate the next sequential contract number for a company within the current year.
   * Pattern: RC-YYYY-NNNN
   */
  async createContract(ctx: CatalogContext, bookingId: string, dto: {
    driver_id?: string;
    driver_licence_number?: string;
    driver_licence_classes?: string[];
    terms?: string;
    deposit_amount?: number;
  }): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    if (booking.status !== 'confirmed') {
      throw new BadRequestException('Only confirmed bookings can have contracts created');
    }

    const year = new Date().getFullYear();

    // Sequential per-company contract number (RC-<year>-0001). Two contracts racing for the same number
    // hit the unique index on (company, number); the loser takes the next number.
    let result: unknown = null;
    for (let attempt = 0; attempt < 5 && !result; attempt++) {
      const [seqRow] = await conn.query(
        `SELECT COALESCE(MAX(substring(contract_number from '(\\d+)$')::int), 0) + 1 AS next
           FROM fleet_rental_contracts
          WHERE company_id IS NOT DISTINCT FROM $1::uuid AND contract_number LIKE $2`,
        [booking.company_id ?? null, `RC-${year}-%`],
      );
      const contractNumber = formatContractNumber(year, Number(seqRow?.next ?? 1));
      try {
        result = await conn.query(
          `INSERT INTO fleet_rental_contracts
             (booking_id, contract_number, driver_id, driver_licence_number, driver_licence_classes,
              terms, deposit_amount, company_id, branch_id, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING *`,
          [bookingId, contractNumber, dto.driver_id ?? null, dto.driver_licence_number ?? null,
           dto.driver_licence_classes ? JSON.stringify(dto.driver_licence_classes) : null,
           dto.terms ?? null, dto.deposit_amount ?? booking.deposit_amount ?? 0,
           booking.company_id, booking.branch_id, ctx.user?.sub ?? null],
        );
      } catch (err: unknown) {
        if ((err as { code?: string }).code !== '23505' || attempt === 4) throw err;
      }
    }
    const contract = returnedRows(result)[0];

    // Link contract to booking
    await conn.query(
      `UPDATE fleet_rental_bookings SET contract_id = $1, updated_at = now() WHERE id = $2`,
      [contract.id, bookingId],
    );

    await this.record(ctx, bookingId, 'note', `Contract ${contract.contract_number} created`, { contract_id: contract.id });
    return contract;
  }

  /**
   * Verify a driver's licence class against the vehicle type requirements from fleet_settings.
   */
  async verifyDriverLicence(
    conn: Queryable,
    vehicleId: string,
    licenceClasses: string[],
  ): Promise<{ valid: boolean; vehicle_type: string; required_classes: string[] }> {
    // Get the vehicle's type
    const [vehicle] = await conn.query(
      `SELECT v.id, v.company_id, COALESCE(t.icon, t.category::text, 'car') AS type_key
         FROM fleet_vehicles v LEFT JOIN fleet_vehicle_types t ON t.id = v.type_id WHERE v.id = $1`,
      [vehicleId],
    );
    if (!vehicle) throw new NotFoundException('Vehicle not found');

    // Get the allowed licence classes map from settings
    const settings = await this.settingsFor(conn, vehicle.company_id ?? null);
    const raw = settings.licence_class_map;
    const classMap: Record<string, string[]> = raw ? (typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, string[]>)) : {};

    const typeKey = vehicle.type_key;
    const valid = isLicenceValid(typeKey, licenceClasses, classMap);
    return {
      valid,
      vehicle_type: typeKey,
      required_classes: classMap[typeKey] ?? [],
    };
  }

  // ── Check-out / Check-in ──────────────────────────────────────────────────

  async checkOut(ctx: CatalogContext, bookingId: string, inspection: {
    odometer_reading: number;
    fuel_level_pct: number;
    soc_pct?: number;
    damage_notes?: string;
    damage_photos?: string[];
    accessories?: string[];
    signature_data?: string;
    notes?: string;
  }): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const booking = await this.transitionBooking(conn, bookingId, 'checked_out', ctx.user?.sub ?? null);
    if (!isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    const result = await conn.query(
      `INSERT INTO fleet_rental_inspections
         (booking_id, inspection_type, odometer_km, fuel_level, charge_level,
          damage_notes, photos, accessories, customer_signature_url, notes,
          company_id, branch_id, inspected_by)
       VALUES ($1, 'check_out', $2, $3, $4, $5, COALESCE($6::jsonb, '[]'::jsonb), COALESCE($7::jsonb, '[]'::jsonb), $8, $9, $10, $11, $12)
       RETURNING *`,
      [bookingId, inspection.odometer_reading, inspection.fuel_level_pct,
       inspection.soc_pct ?? null, inspection.damage_notes ?? null,
       inspection.damage_photos ? JSON.stringify(inspection.damage_photos) : null,
       inspection.accessories ? JSON.stringify(inspection.accessories) : null,
       inspection.signature_data ?? null, inspection.notes ?? null,
       booking.company_id, booking.branch_id, ctx.user?.sub ?? null],
    );
    const insp = returnedRows(result)[0];

    // Update vehicle odometer
    await conn.query(
      `UPDATE fleet_vehicles SET current_odometer_km = GREATEST(COALESCE(current_odometer_km, 0), $1), updated_at = now() WHERE id = $2`,
      [inspection.odometer_reading, booking.vehicle_id],
    );

    await this.record(ctx, bookingId, 'stage_changed', 'Vehicle checked out', {
      odometer: inspection.odometer_reading, fuel_pct: inspection.fuel_level_pct,
    });
    return insp;
  }

  async checkIn(ctx: CatalogContext, bookingId: string, inspection: {
    odometer_reading: number;
    fuel_level_pct: number;
    soc_pct?: number;
    damage_notes?: string;
    damage_photos?: string[];
    accessories?: string[];
    signature_data?: string;
    notes?: string;
    needs_cleaning?: boolean;
  }): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const booking = await this.transitionBooking(conn, bookingId, 'checked_in', ctx.user?.sub ?? null);
    if (!isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    const result = await conn.query(
      `INSERT INTO fleet_rental_inspections
         (booking_id, inspection_type, odometer_km, fuel_level, charge_level,
          damage_notes, photos, accessories, customer_signature_url, notes, needs_cleaning,
          company_id, branch_id, inspected_by)
       VALUES ($1, 'check_in', $2, $3, $4, $5, COALESCE($6::jsonb, '[]'::jsonb), COALESCE($7::jsonb, '[]'::jsonb), $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [bookingId, inspection.odometer_reading, inspection.fuel_level_pct,
       inspection.soc_pct ?? null, inspection.damage_notes ?? null,
       inspection.damage_photos ? JSON.stringify(inspection.damage_photos) : null,
       inspection.accessories ? JSON.stringify(inspection.accessories) : null,
       inspection.signature_data ?? null, inspection.notes ?? null,
       inspection.needs_cleaning ?? false,
       booking.company_id, booking.branch_id, ctx.user?.sub ?? null],
    );
    const insp = returnedRows(result)[0];

    // Update vehicle odometer
    await conn.query(
      `UPDATE fleet_vehicles SET current_odometer_km = GREATEST(COALESCE(current_odometer_km, 0), $1), updated_at = now() WHERE id = $2`,
      [inspection.odometer_reading, booking.vehicle_id],
    );

    await this.record(ctx, bookingId, 'stage_changed', 'Vehicle checked in', {
      odometer: inspection.odometer_reading, fuel_pct: inspection.fuel_level_pct,
    });
    return insp;
  }

  // ── Return charges calculation ────────────────────────────────────────────

  /**
   * Calculate and store return charges for a booking.
   * Reads checkout and checkin inspection data to compute all charges.
   */
  async calculateReturnCharges(ctx: CatalogContext, bookingId: string, overrides?: {
    damage_amount?: number;
    needs_cleaning?: boolean;
  }): Promise<ChargeBreakdown> {
    const { conn, scope } = await this.open(ctx);
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    if (!['checked_in', 'completed'].includes(booking.status)) {
      throw new BadRequestException('Charges can only be calculated after check-in');
    }

    // Get checkout and checkin inspections
    const inspections: Row[] = await conn.query(
      `SELECT * FROM fleet_rental_inspections WHERE booking_id = $1 ORDER BY created_at`,
      [bookingId],
    );
    const checkout = inspections.filter((i) => i.inspection_type === 'check_out').pop();
    const checkin = inspections.filter((i) => i.inspection_type === 'check_in').pop();
    if (!checkout || !checkin) throw new BadRequestException('Both checkout and checkin inspections are required');

    // Get vehicle info (fuel tank, battery)
    const [vehicle] = await conn.query(
      `SELECT * FROM fleet_vehicles WHERE id = $1`,
      [booking.vehicle_id],
    );
    if (!vehicle) throw new NotFoundException('Vehicle not found');

    // Get price list entry
    const priceList = await this.getPriceList(conn, booking.class_id ?? null, booking.customer_id, booking.start_date);

    // Fleet settings (key/value) for surcharges and prices
    const settings = await this.settingsFor(conn, booking.company_id ?? null);

    // Fines recorded against the vehicle during the rental
    const [finesRow] = await conn.query(
      `SELECT COALESCE(SUM(cost), 0) AS total_fines
         FROM fleet_incidents
        WHERE vehicle_id = $1 AND date >= $2::date AND date <= COALESCE($4::timestamptz, $3::timestamptz)::date AND incident_type = 'fine'`,
      [booking.vehicle_id, booking.start_date, booking.end_date, booking.actual_end ?? null],
    );

    const bookedDays = Math.max(1, Math.ceil(
      (new Date(booking.end_date).getTime() - new Date(booking.start_date).getTime()) / (1000 * 60 * 60 * 24),
    ));
    const actualDays = Math.max(1, Math.ceil(
      (new Date(checkin.inspected_at ?? checkin.created_at).getTime() - new Date(checkout.inspected_at ?? checkout.created_at).getTime()) / (1000 * 60 * 60 * 24),
    ));

    const charges = calculateCharges(
      {
        daily_rate: Number(priceList?.rate_day ?? 0),
        included_km_per_day: Number(priceList?.included_km_per_day ?? 0),
        overage_rate_per_km: Number(priceList?.overage_rate_km ?? priceList?.rate_per_km ?? 0),
        late_surcharge: Number(settings?.late_surcharge ?? 1),
        fuel_price_per_litre: Number(settings?.fuel_price_per_litre ?? 0),
        kwh_price: Number(settings?.kwh_price ?? 0),
        cleaning_fee: Number(settings?.cleaning_fee ?? 0),
      },
      {
        booked_days: bookedDays,
        actual_days: actualDays,
        checkout_odometer: Number(checkout.odometer_km ?? 0),
        checkin_odometer: Number(checkin.odometer_km ?? 0),
        checkout_fuel_pct: Number(checkout.fuel_level ?? 0),
        checkin_fuel_pct: Number(checkin.fuel_level ?? 0),
        checkout_soc_pct: Number(checkout.charge_level ?? 0),
        checkin_soc_pct: Number(checkin.charge_level ?? 0),
        fuel_tank_litres: Number(vehicle.tank_capacity_litres ?? 0),
        battery_kwh: Number(vehicle.battery_capacity_kwh ?? 0),
        deposit_paid: Number(booking.deposit_paid ?? booking.deposit_amount ?? 0),
      },
      overrides?.damage_amount ?? 0,
      Number(finesRow?.total_fines ?? 0),
      overrides?.needs_cleaning ?? checkin.needs_cleaning ?? false,
    );

    // Store charges in fleet_rental_charges
    const chargeTypes: { type: string; amount: number; description: string }[] = [
      { type: 'rental', amount: charges.base_rental, description: `Base rental: ${bookedDays} days` },
    ];
    if (charges.extra_days_amount > 0) {
      chargeTypes.push({ type: 'late_return', amount: charges.extra_days_amount, description: `Late return: ${charges.extra_days} extra days` });
    }
    if (charges.extra_km_amount > 0) {
      chargeTypes.push({ type: 'extra_km', amount: charges.extra_km_amount, description: `Extra km: ${charges.extra_km} km` });
    }
    if (charges.missing_fuel_amount > 0) {
      chargeTypes.push({ type: 'fuel', amount: charges.missing_fuel_amount, description: `Missing fuel: ${charges.missing_fuel_litres} litres` });
    }
    if (charges.missing_charge_amount > 0) {
      chargeTypes.push({ type: 'fuel', amount: charges.missing_charge_amount, description: `Missing charge: ${charges.missing_charge_kwh} kWh` });
    }
    if (charges.cleaning_amount > 0) {
      chargeTypes.push({ type: 'cleaning', amount: charges.cleaning_amount, description: 'Cleaning fee' });
    }
    if (charges.damage_amount > 0) {
      chargeTypes.push({ type: 'damage', amount: charges.damage_amount, description: 'Damage charges' });
    }
    if (charges.fines_amount > 0) {
      chargeTypes.push({ type: 'fine', amount: charges.fines_amount, description: 'Traffic fines' });
    }
    if (charges.deposit_credit > 0) {
      chargeTypes.push({ type: 'deposit_refund', amount: -charges.deposit_credit, description: 'Deposit credit' });
    }

    // Clear old charges and insert new ones
    await conn.query(`DELETE FROM fleet_rental_charges WHERE booking_id = $1`, [bookingId]);
    for (const c of chargeTypes) {
      await conn.query(
        `INSERT INTO fleet_rental_charges (booking_id, charge_type, amount, quantity, total, description, company_id, branch_id, created_by)
         VALUES ($1, $2::fleet_charge_type, $3, 1, $3, $4, $5, $6, $7)`,
        [bookingId, c.type, c.amount, c.description, booking.company_id, booking.branch_id, ctx.user?.sub ?? null],
      );
    }

    // Update booking with total
    await conn.query(
      `UPDATE fleet_rental_bookings SET total_charges = $1, updated_at = now() WHERE id = $2`,
      [charges.total_due, bookingId],
    );

    await this.record(ctx, bookingId, 'note', `Return charges calculated: ${charges.total_due} ETB`, {
      breakdown: charges,
    });

    return charges;
  }

  // ── Complete ─────────────────────────────────────────────────────────────

  async completeBooking(ctx: CatalogContext, bookingId: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const booking = await this.transitionBooking(conn, bookingId, 'completed', ctx.user?.sub ?? null);
    if (!isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    // The vehicle is free again as soon as no open booking covers it (availability is read from bookings).
    await conn.query(`UPDATE fleet_rental_bookings SET actual_end = COALESCE(actual_end, now()) WHERE id = $1`, [bookingId]);

    await this.record(ctx, bookingId, 'stage_changed', 'Rental booking completed', { from: 'checked_in', to: 'completed' });
    return booking;
  }

  // ── Price list ──────────────────────────────────────────────────────────────

  /**
   * Find the applicable price list entry: customer-specific first, then class default.
   * Checks date validity.
   */
  async getPriceList(conn: Queryable, classId: string | null, customerId?: string | null, date?: string | null): Promise<Row | null> {
    if (!classId) return null;
    const day = date ?? new Date().toISOString().slice(0, 10);

    // Try customer-specific price first
    if (customerId) {
      const [specific] = await conn.query(
        `SELECT * FROM fleet_rental_price_lists
          WHERE class_id = $1 AND customer_id = $2
            AND (valid_from IS NULL OR valid_from <= $3::date)
            AND (valid_to IS NULL OR valid_to >= $3::date)
          ORDER BY created_at DESC LIMIT 1`,
        [classId, customerId, day],
      );
      if (specific) return specific;
    }

    // Fall back to default class price
    const [defaultPrice] = await conn.query(
      `SELECT * FROM fleet_rental_price_lists
        WHERE class_id = $1 AND customer_id IS NULL
          AND (valid_from IS NULL OR valid_from <= $2::date)
          AND (valid_to IS NULL OR valid_to >= $2::date)
        ORDER BY created_at DESC LIMIT 1`,
      [classId, day],
    );
    return defaultPrice ?? null;
  }

  // ── Timesheets (construction equipment) ───────────────────────────────────

  async createTimesheet(ctx: CatalogContext, bookingId: string, dto: {
    vehicle_id: string;
    operator_id?: string;
    hours: number;
    date: string;
    notes?: string;
  }): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    if (!['checked_out', 'checked_in'].includes(booking.status)) {
      throw new BadRequestException('Timesheets can only be added during active rentals');
    }

    const result = await conn.query(
      `INSERT INTO fleet_rental_timesheets
         (booking_id, vehicle_id, operator_id, hours, date, notes,
          company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [bookingId, dto.vehicle_id, dto.operator_id ?? null, dto.hours, dto.date,
       dto.notes ?? null, booking.company_id, booking.branch_id, ctx.user?.sub ?? null],
    );
    return returnedRows(result)[0];
  }

  async approveTimesheet(ctx: CatalogContext, timesheetId: string, customerSignature?: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [ts] = await conn.query(`SELECT * FROM fleet_rental_timesheets WHERE id = $1`, [timesheetId]);
    if (!ts || !isVisible(scope, ts.company_id, ts.branch_id)) throw new NotFoundException('Timesheet not found');

    if (ts.approved) throw new BadRequestException('Timesheet is already approved');

    const [updated] = returnedRows(await conn.query(
      `UPDATE fleet_rental_timesheets
         SET approved = true, customer_signature_url = $1, approved_at = now(), updated_at = now(), updated_by = $2
       WHERE id = $3 RETURNING *`,
      [customerSignature ?? null, ctx.user?.sub ?? null, timesheetId],
    ));
    return updated;
  }

  /**
   * Create charges from approved timesheets for a booking.
   */
  async billApprovedTimesheets(ctx: CatalogContext, bookingId: string): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');

    // Get approved, unbilled timesheets
    const timesheets: Row[] = await conn.query(
      `SELECT * FROM fleet_rental_timesheets
        WHERE booking_id = $1 AND approved = true AND billed = false
        ORDER BY date`,
      [bookingId],
    );
    if (!timesheets.length) throw new BadRequestException('No approved unbilled timesheets found');

    // Get hourly rate from price list
    const priceList = await this.getPriceList(conn, booking.class_id ?? null, booking.customer_id, booking.start_date);
    const hourlyRate = Number(priceList?.rate_hour ?? 0);

    const charges: Row[] = [];
    for (const ts of timesheets) {
      const amount = round2(Number(ts.hours) * hourlyRate);
      const result = await conn.query(
        `INSERT INTO fleet_rental_charges
           (booking_id, charge_type, amount, quantity, total, description, timesheet_id, company_id, branch_id, created_by)
         VALUES ($1, 'extra_hours', $2, 1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [bookingId, amount, `Timesheet ${ts.date}: ${ts.hours}h at ${hourlyRate}/h`,
         ts.id, booking.company_id, booking.branch_id, ctx.user?.sub ?? null],
      );
      charges.push(returnedRows(result)[0]);

      // Mark as billed
      await conn.query(
        `UPDATE fleet_rental_timesheets SET billed = true, updated_at = now() WHERE id = $1`,
        [ts.id],
      );
    }

    const totalBilled = charges.reduce((sum, c) => sum + Number(c.amount), 0);
    await this.record(ctx, bookingId, 'note', `${charges.length} timesheets billed: ${round2(totalBilled)} ETB`);

    return charges;
  }

  // ── Controller-facing adapters ──────────────────────────────────────────────

  async listBookings(ctx: CatalogContext, q: Record<string, unknown>) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'b', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.status) { where.push(`b.status = $${params.length + 1}`); params.push(q.status); }
    if (q.customer_id) { where.push(`b.customer_id = $${params.length + 1}`); params.push(q.customer_id); }
    if (q.vehicle_id) { where.push(`b.vehicle_id = $${params.length + 1}`); params.push(q.vehicle_id); }
    if (q.from) { where.push(`b.start_date >= $${params.length + 1}::date`); params.push(q.from); }
    if (q.to) { where.push(`b.end_date <= $${params.length + 1}::date`); params.push(q.to); }
    if (q.search) { where.push(`b.booking_number ILIKE $${params.length + 1}`); params.push(`%${q.search}%`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const page = Number(q.page ?? 1);
    const limit = Number(q.limit ?? 40);
    const offset = (page - 1) * limit;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_rental_bookings b ${w}`, params);
    const rows = await conn.query(
      `SELECT b.* FROM fleet_rental_bookings b ${w} ORDER BY b.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async updateBooking(ctx: CatalogContext, id: string, dto: Record<string, unknown>) {
    const { conn, scope } = await this.open(ctx);
    const [existing] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) throw new NotFoundException('Booking not found');
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];
    for (const key of ['vehicle_id', 'class_id', 'customer_id', 'start_date', 'end_date', 'buffer_hours', 'notes']) {
      if (dto[key] !== undefined) { sets.push(`${key} = $${params.length + 1}`); params.push(dto[key]); }
    }
    const [row] = returnedRows(await conn.query(`UPDATE fleet_rental_bookings SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params));
    return row;
  }

  async removeBooking(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [existing] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) throw new NotFoundException('Booking not found');
    if (!['draft', 'cancelled'].includes(existing.status)) throw new BadRequestException('Only draft or cancelled bookings can be deleted');
    await conn.query(`DELETE FROM fleet_rental_bookings WHERE id = $1`, [id]);
    return { deleted: true };
  }

  async getContract(ctx: CatalogContext, bookingId: string) {
    const { conn, scope } = await this.open(ctx);
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');
    const [contract] = await conn.query(`SELECT * FROM fleet_rental_contracts WHERE booking_id = $1`, [bookingId]);
    if (!contract) throw new NotFoundException('Contract not found');
    return contract;
  }

  async createInspection(ctx: CatalogContext, dto: Record<string, unknown>) {
    const { conn, scope } = await this.open(ctx);
    const bookingId = dto.booking_id as string;
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');
    const [row] = returnedRows(await conn.query(
      `INSERT INTO fleet_rental_inspections
         (booking_id, inspection_type, odometer_km, engine_hours, fuel_level, charge_level, damage_notes, photos, accessories, customer_signature_url, staff_signature_url, inspector_id, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13, $14) RETURNING *`,
      [bookingId, dto.inspection_type, dto.odometer_km ?? null, dto.engine_hours ?? null,
       dto.fuel_level ?? null, dto.charge_level ?? null, dto.damage_notes ?? null,
       dto.photos ? JSON.stringify(dto.photos) : null, dto.accessories ? JSON.stringify(dto.accessories) : null,
       dto.customer_signature_url ?? null, dto.staff_signature_url ?? null,
       ctx.user?.sub ?? null, booking.company_id, booking.branch_id],
    ));
    return row;
  }

  async createCharge(ctx: CatalogContext, dto: Record<string, unknown>) {
    const { conn, scope } = await this.open(ctx);
    const bookingId = dto.booking_id as string;
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking || !isVisible(scope, booking.company_id, booking.branch_id)) throw new NotFoundException('Booking not found');
    const [row] = returnedRows(await conn.query(
      `INSERT INTO fleet_rental_charges (booking_id, charge_type, description, amount, quantity, total, company_id, branch_id, created_by)
       VALUES ($1, $2::fleet_charge_type, $3, $4, $5, round(($4::numeric) * ($5::numeric), 2), $6, $7, $8) RETURNING *`,
      [bookingId, dto.charge_type, dto.description ?? null, dto.amount, dto.quantity ?? 1,
       booking.company_id, booking.branch_id, ctx.user?.sub ?? null],
    ));
    return row;
  }

  // ── Rental classes and price lists (what is rented and at which rates) ──────────

  private static readonly CLASS_FIELDS = ['name', 'description', 'vehicle_type_id', 'photo_urls', 'specs'] as const;
  private static readonly PRICE_FIELDS = ['class_id', 'customer_id', 'rate_hour', 'rate_half_day', 'rate_day', 'rate_week', 'rate_month', 'rate_per_km',
    'included_km_per_day', 'included_hours_per_day', 'overage_rate_km', 'overage_rate_hour', 'weekend_surcharge_pct', 'with_operator',
    'standby_rate_hour', 'mobilization_fee', 'demobilization_fee', 'fuel_responsibility', 'minimum_hours_per_day', 'valid_from', 'valid_to'] as const;
  private static readonly JSON_FIELDS = new Set(['photo_urls', 'specs']);

  private async insertRow(ctx: CatalogContext, table: string, fields: readonly string[], dto: Record<string, unknown>): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const cols = fields.filter((f) => dto[f] !== undefined);
    const vals = cols.map((c) => (FleetRentalService.JSON_FIELDS.has(c) ? JSON.stringify(dto[c] ?? null) : dto[c]));
    cols.push('company_id', 'branch_id');
    vals.push(defaultRecordCompany(scope) ?? null, defaultRecordBranch(scope) ?? null);
    const [row] = await conn.query(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, vals);
    return row;
  }

  private async updateRow(ctx: CatalogContext, table: string, fields: readonly string[], id: string, dto: Record<string, unknown>): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [cur] = await conn.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    if (!cur || !isVisible(scope, cur.company_id, cur.branch_id)) throw new NotFoundException('Not found');
    const cols = fields.filter((f) => dto[f] !== undefined);
    if (!cols.length) return cur;
    const vals = cols.map((c) => (FleetRentalService.JSON_FIELDS.has(c) ? JSON.stringify(dto[c] ?? null) : dto[c]));
    const [row] = returnedRows(await conn.query(
      `UPDATE ${table} SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...vals]));
    return row;
  }

  async listClasses(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'c', 1);
    if (f) params.push(f.param);
    return conn.query(
      `SELECT c.*, vt.name AS vehicle_type_name,
              (SELECT count(*)::int FROM fleet_rental_price_lists pl WHERE pl.class_id = c.id) AS price_lists
         FROM fleet_rental_classes c LEFT JOIN fleet_vehicle_types vt ON vt.id = c.vehicle_type_id
        ${f ? `WHERE ${f.sql}` : ''} ORDER BY c.name`, params);
  }

  createClass(ctx: CatalogContext, dto: Record<string, unknown>) {
    if (!String(dto.name ?? '').trim()) throw new BadRequestException('Give the rental class a name');
    return this.insertRow(ctx, 'fleet_rental_classes', FleetRentalService.CLASS_FIELDS, dto);
  }

  updateClass(ctx: CatalogContext, id: string, dto: Record<string, unknown>) {
    return this.updateRow(ctx, 'fleet_rental_classes', FleetRentalService.CLASS_FIELDS, id, dto);
  }

  async listPriceLists(ctx: CatalogContext, q: Record<string, unknown>) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.class_id ?? null];
    const where = ['($1::uuid IS NULL OR p.class_id = $1)'];
    const f = companyFilter(scope, 'p', 2);
    if (f) { params.push(f.param); where.push(f.sql); }
    return conn.query(
      `SELECT p.*, c.name AS class_name, ct.name AS customer_name
         FROM fleet_rental_price_lists p JOIN fleet_rental_classes c ON c.id = p.class_id LEFT JOIN contacts ct ON ct.id = p.customer_id
        WHERE ${where.join(' AND ')} ORDER BY c.name, p.customer_id NULLS FIRST, p.valid_from DESC NULLS LAST`, params);
  }

  createPriceList(ctx: CatalogContext, dto: Record<string, unknown>) {
    return this.insertRow(ctx, 'fleet_rental_price_lists', FleetRentalService.PRICE_FIELDS, dto);
  }

  updatePriceList(ctx: CatalogContext, id: string, dto: Record<string, unknown>) {
    return this.updateRow(ctx, 'fleet_rental_price_lists', FleetRentalService.PRICE_FIELDS, id, dto);
  }

  async deletePriceList(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [cur] = await conn.query(`SELECT * FROM fleet_rental_price_lists WHERE id = $1`, [id]);
    if (!cur || !isVisible(scope, cur.company_id, cur.branch_id)) throw new NotFoundException('Not found');
    await conn.query(`DELETE FROM fleet_rental_price_lists WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  /** Rows of a rental table for a booking (or all, newest first), within the person's companies. */
  private async listFor(ctx: CatalogContext, table: 'fleet_rental_contracts' | 'fleet_rental_inspections' | 'fleet_rental_charges', q: Record<string, unknown>) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.booking_id ?? null];
    const where = ['($1::uuid IS NULL OR x.booking_id = $1)'];
    const f = companyFilter(scope, 'b', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const page = Math.max(1, Number(q.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(q.limit ?? 40)));
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM ${table} x JOIN fleet_rental_bookings b ON b.id = x.booking_id ${w}`, params);
    const rows = await conn.query(
      `SELECT x.*, b.customer_id, b.vehicle_id, b.status AS booking_status
         FROM ${table} x JOIN fleet_rental_bookings b ON b.id = x.booking_id ${w}
        ORDER BY x.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data: rows, meta: { total, page, limit } };
  }

  listContracts(ctx: CatalogContext, q: Record<string, unknown>) {
    return this.listFor(ctx, 'fleet_rental_contracts', q);
  }

  listInspections(ctx: CatalogContext, q: Record<string, unknown>) {
    return this.listFor(ctx, 'fleet_rental_inspections', q);
  }

  listCharges(ctx: CatalogContext, q: Record<string, unknown>) {
    return this.listFor(ctx, 'fleet_rental_charges', q);
  }

  async listTimesheets(ctx: CatalogContext, q: Record<string, unknown>) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.booking_id) { where.push(`t.booking_id = $${params.length + 1}`); params.push(q.booking_id); }
    if (q.vehicle_id) { where.push(`t.vehicle_id = $${params.length + 1}`); params.push(q.vehicle_id); }
    if (q.from) { where.push(`t.date >= $${params.length + 1}::date`); params.push(q.from); }
    if (q.to) { where.push(`t.date <= $${params.length + 1}::date`); params.push(q.to); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const page = Number(q.page ?? 1);
    const limit = Number(q.limit ?? 40);
    const offset = (page - 1) * limit;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_rental_timesheets t ${w}`, params);
    const rows = await conn.query(
      `SELECT t.* FROM fleet_rental_timesheets t ${w} ORDER BY t.date DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );
    return { data: rows, meta: { total, page, limit } };
  }
}
