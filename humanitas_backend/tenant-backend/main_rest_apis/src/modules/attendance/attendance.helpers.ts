import type { DataSource } from 'typeorm';
import { DatabaseService } from '../database/database.service';

/** Shared helpers used by the attendance services (moved verbatim from AttendanceService). */

// Get company timezone from general settings
export async function getCompanyTimezone(connection: DataSource): Promise<string> {
  try {
    const result = await connection.query(
      `SELECT data FROM settings WHERE category = 'general'`,
    );
    if (result && result.length > 0 && result[0].data) {
      const settings =
        typeof result[0].data === 'string'
          ? JSON.parse(result[0].data)
          : result[0].data;
      return settings.timezone || 'UTC';
    }
  } catch (e) {
    console.log(
      '[Attendance] Could not get timezone from settings, using UTC',
    );
  }
  return 'UTC';
}


// Get HR settings
export async function getHRSettings(connection: DataSource): Promise<any> {
  try {
    const result = await connection.query(
      `SELECT data FROM settings WHERE category = 'hr'`,
    );
    if (result && result.length > 0 && result[0].data) {
      return typeof result[0].data === 'string'
        ? JSON.parse(result[0].data)
        : result[0].data;
    }
  } catch (e) {
    console.log('[Attendance] Could not get HR settings');
  }
  return {};
}


// Get current date/time in company timezone
export function getCurrentTimeInTimezone(timezone: string): {
  now: Date;
  today: string;
  currentMinutes: number;
} {
  const now = new Date();

  // Get time components in the specified timezone
  const options: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  };

  const formatter = new Intl.DateTimeFormat('en-CA', options);
  const parts = formatter.formatToParts(now);

  const dateParts: Record<string, string> = {};
  for (const part of parts) {
    dateParts[part.type] = part.value;
  }

  const year = dateParts.year;
  const month = dateParts.month;
  const day = dateParts.day;
  const hour = parseInt(dateParts.hour, 10);
  const minute = parseInt(dateParts.minute, 10);

  const today = `${year}-${month}-${day}`;
  const currentMinutes = hour * 60 + minute;

  // Create a date object representing the local time in the timezone
  const localNow = new Date(
    `${today}T${dateParts.hour}:${dateParts.minute}:${dateParts.second}`,
  );

  return { now: localNow, today, currentMinutes };
}


// Audit Log Helper
export async function logToTenantAudit(
  databaseService: DatabaseService,
  tenantId: string,
  userId: string,
  action: string,
  targetId: string,
  details: any,
) {
  try {
    console.error(`[Audit] Logging action: ${action} by user: ${userId}`);
    const connection = await databaseService.getTenantConnectionById(tenantId);
    await connection.query(
      `INSERT INTO audit_logs (user_id, action, target_id, details) VALUES ($1, $2, $3, $4)`,
      [userId, action, targetId, details],
    );
    console.error(`[Audit] Successfully logged action: ${action}`);
  } catch (error) {
    console.error('Failed to log audit:', error);
  }
}

/**
 * A terminal's clock time ("2026-12-21 13:42:19", the company's wall clock, no zone) as the instant
 * it names in the company timezone. With no timezone set (UTC) the result is unchanged from reading
 * it as UTC. Returns an invalid Date when the text is not a date and time.
 */
export function deviceTimeToDate(text: string, timezone: string): Date {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(text ?? ''));
  if (!m) return new Date(NaN);
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  const tz = timezone || 'UTC';
  let offset: (at: number) => number;
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    offset = (at: number) => {
      const p = Object.fromEntries(fmt.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
    };
  } catch {
    return new Date(wall); // unknown timezone name: read as UTC, as before
  }
  // The offset at the guessed instant, then once more at the corrected one (daylight-saving edges).
  const first = wall - offset(wall);
  return new Date(wall - offset(first));
}

/** The first "yyyy-mm-dd hh:mm:ss" in a terminal's raw punch line, or null. */
export function deviceTimeInLine(line: string | null | undefined): string | null {
  return /\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?/.exec(String(line ?? ''))?.[0] ?? null;
}
