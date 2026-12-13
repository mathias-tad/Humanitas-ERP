import { Injectable } from '@nestjs/common';
import { FleetService } from './fleet.service';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;

/** Ethiopian licence classes by vehicle category. */
const MOTORCYCLE_CLASSES = ['A1', 'A2', 'A3'];
const LIGHT_CLASSES = ['B'];
const HEAVY_CLASSES = ['C1', 'C2', 'C3'];
const PASSENGER_CLASSES = ['D1', 'D2', 'D3'];
const PROFESSIONAL_CLASSES = ['P'];

/** All valid Ethiopian licence classes. */
export const ALL_LICENCE_CLASSES = [
  ...MOTORCYCLE_CLASSES, ...LIGHT_CLASSES, ...HEAVY_CLASSES,
  ...PASSENGER_CLASSES, ...PROFESSIONAL_CLASSES,
];

/**
 * Validate that at least one licence class is appropriate for the vehicle category.
 * Pure function usable without DI.
 */
export function validateLicenceClasses(
  classes: string[] | undefined,
  vehicleCategory?: string,
): { valid: boolean; message?: string } {
  if (!classes || classes.length === 0) return { valid: true };
  if (!vehicleCategory) return { valid: true };

  switch (vehicleCategory) {
    case 'vehicle':
      if (classes.some((c) => [...LIGHT_CLASSES, ...HEAVY_CLASSES, ...PASSENGER_CLASSES].includes(c))) {
        return { valid: true };
      }
      return { valid: false, message: 'Vehicle category requires at least one B, C, or D class licence' };

    case 'construction':
    case 'agriculture':
      if (classes.some((c) => HEAVY_CLASSES.includes(c))) return { valid: true };
      return { valid: false, message: `${vehicleCategory} category requires at least one C class licence` };

    default:
      return { valid: true };
  }
}

/**
 * Calculate safety score based on incidents. Start at 50, deduct per type, clamp 0-100.
 * Pure function usable without DI.
 */
export function calculateSafetyScore(
  incidents: Array<{ incident_type: string; cost?: number | null }>,
): number {
  const deductions: Record<string, number> = {
    accident: 15,
    fine: 5,
    violation: 10,
    complaint: 3,
    other: 2,
  };
  let score = 50;
  for (const inc of incidents) {
    score -= deductions[inc.incident_type] ?? 2;
  }
  return Math.max(0, Math.min(100, score));
}

/**
 * Injectable driver service for DI context. Wraps the pure functions and adds
 * DB-backed variants (e.g. calculating safety score from stored incidents).
 */
@Injectable()
export class FleetDriversService {
  constructor(private readonly fleet: FleetService) {}

  validateLicenceForVehicle(driverClasses: string[] | null, vehicleCategory: string | null): string | null {
    if (!driverClasses?.length || !vehicleCategory) return null;
    const result = validateLicenceClasses(driverClasses, vehicleCategory);
    return result.valid ? null : (result.message ?? 'Invalid licence for this vehicle category');
  }

  async calculateSafetyScoreForDriver(ctx: CatalogContext, driverId: string): Promise<number> {
    const { conn } = await this.fleet.open(ctx);
    const [result] = await conn.query(
      `SELECT
         count(*) FILTER (WHERE incident_type = 'accident')::int   AS accidents,
         count(*) FILTER (WHERE incident_type = 'violation')::int  AS violations,
         count(*) FILTER (WHERE incident_type = 'fine')::int       AS fines,
         count(*) FILTER (WHERE incident_type = 'complaint')::int  AS complaints
       FROM fleet_incidents WHERE driver_id = $1 AND date >= (CURRENT_DATE - INTERVAL '12 months')`,
      [driverId],
    );
    const incidents: Array<{ incident_type: string }> = [];
    for (let i = 0; i < Number(result?.accidents ?? 0); i++) incidents.push({ incident_type: 'accident' });
    for (let i = 0; i < Number(result?.violations ?? 0); i++) incidents.push({ incident_type: 'violation' });
    for (let i = 0; i < Number(result?.fines ?? 0); i++) incidents.push({ incident_type: 'fine' });
    for (let i = 0; i < Number(result?.complaints ?? 0); i++) incidents.push({ incident_type: 'complaint' });
    return calculateSafetyScore(incidents);
  }
}
