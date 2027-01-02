import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { companyFilter, resolveCompanyScope } from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateIotDeviceDto,
  UpdateIotDeviceDto,
  ListIotDevicesQueryDto,
  CreateIotReadingDto,
  ListIotReadingsQueryDto,
  ListIotAlertsQueryDto,
  CreateIotAlertRuleDto,
  UpdateIotAlertRuleDto,
  ListIotAlertRulesQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class IotService {
  private readonly logger = new Logger(IotService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Devices ─────────────────────────────────────────────────────────────

  async listDevices(ctx: CatalogContext, query: ListIotDevicesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'd', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.device_type) { params.push(q.device_type); where.push(`d.device_type = $${params.length}`); }
    if (q.status) { params.push(q.status); where.push(`d.status = $${params.length}`); }
    if (q.equipment_id) { params.push(q.equipment_id); where.push(`d.equipment_id = $${params.length}`); }
    if (q.work_center_id) { params.push(q.work_center_id); where.push(`d.work_center_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(d.name ILIKE $${params.length} OR d.code ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT d.*, wc.name AS work_center_name, e.name AS equipment_name
           FROM mrp_iot_devices d
           LEFT JOIN mrp_work_centers wc ON wc.id = d.work_center_id
           LEFT JOIN mrp_equipment e ON e.id = d.equipment_id
         ${w}
         ORDER BY d.name
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_iot_devices d ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getDevice(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT d.*, wc.name AS work_center_name, e.name AS equipment_name
         FROM mrp_iot_devices d
         LEFT JOIN mrp_work_centers wc ON wc.id = d.work_center_id
         LEFT JOIN mrp_equipment e ON e.id = d.equipment_id
        WHERE d.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('IoT device not found');
    return row;
  }

  async createDevice(ctx: CatalogContext, dto: CreateIotDeviceDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_iot_devices
         (name, code, device_type, protocol, connection_string, work_center_id, equipment_id,
          poll_interval_sec, active, notes,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)
       RETURNING *`,
      [
        d.name, d.code ?? null, d.device_type ?? 'sensor', d.protocol ?? 'mqtt',
        d.connection_string ?? null, d.work_center_id ?? null, d.equipment_id ?? null,
        d.poll_interval_sec ?? 60, d.active ?? true, d.notes ?? null,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateDevice(ctx: CatalogContext, id: string, dto: UpdateIotDeviceDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.name !== undefined) push('name', d.name);
    if (d.code !== undefined) push('code', d.code);
    if (d.device_type !== undefined) push('device_type', d.device_type);
    if (d.protocol !== undefined) push('protocol', d.protocol);
    if (d.connection_string !== undefined) push('connection_string', d.connection_string);
    if (d.work_center_id !== undefined) push('work_center_id', d.work_center_id);
    if (d.equipment_id !== undefined) push('equipment_id', d.equipment_id);
    if (d.poll_interval_sec !== undefined) push('poll_interval_sec', d.poll_interval_sec);
    if (d.active !== undefined) push('active', d.active);
    if (d.notes !== undefined) push('notes', d.notes);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_iot_devices WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_iot_devices', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_iot_devices SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('IoT device not found');
    return updated;
  }

  async deleteDevice(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_iot_devices', 2);
    if (cf) params.push(cf.param);
    const [device] = await conn.query(`SELECT id FROM mrp_iot_devices WHERE id = $1${cf ? ` AND ${cf.sql}` : ''}`, params);
    if (!device) throw new NotFoundException('IoT device not found');
    await conn.query(`DELETE FROM mrp_iot_alert_rules WHERE device_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_iot_alerts WHERE device_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_iot_readings WHERE device_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_iot_devices WHERE id = $1`, [id]);
  }

  // ── Readings ────────────────────────────────────────────────────────────

  async listReadings(ctx: CatalogContext, query: ListIotReadingsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;
    const deviceId = (query as unknown as Row).device_id as string;

    const params: unknown[] = [deviceId];
    const where: string[] = ['r.device_id = $1'];

    const q = query as unknown as Row;
    if (q.metric) { params.push(q.metric); where.push(`r.metric = $${params.length}`); }
    if (q.from) { params.push(q.from); where.push(`r.recorded_at >= $${params.length}`); }
    if (q.to) { params.push(q.to); where.push(`r.recorded_at <= $${params.length}`); }

    const w = `WHERE ${where.join(' AND ')}`;
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT r.*
           FROM mrp_iot_readings r
         ${w}
         ORDER BY r.recorded_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_iot_readings r ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createReading(ctx: CatalogContext, dto: CreateIotReadingDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const deviceId = d.device_id as string;

    const dParams: unknown[] = [deviceId];
    const df = companyFilter(scope, 'mrp_iot_devices', 2);
    if (df) dParams.push(df.param);
    const [device] = await conn.query(`SELECT * FROM mrp_iot_devices WHERE id = $1 AND active = true${df ? ` AND ${df.sql}` : ''}`, dParams);
    if (!device) throw new NotFoundException('Device not found or inactive');

    const [reading] = await conn.query(
      `INSERT INTO mrp_iot_readings
         (device_id, metric, value, unit, string_value, recorded_at)
       VALUES ($1,$2,$3,$4,$5,COALESCE($6::timestamptz, now()))
       RETURNING *`,
      [
        deviceId, d.metric, d.value ?? null, d.unit ?? null,
        d.string_value ?? null, d.recorded_at ?? null,
      ],
    );

    await conn.query(
      `UPDATE mrp_iot_devices SET last_seen_at = now(), last_value = $2 WHERE id = $1`,
      [deviceId, d.value ?? null],
    );

    // Check alert rules for threshold breaches
    if (d.value != null) {
      await this.checkAlertRules(ctx, conn, deviceId, d.metric as string, Number(d.value), reading as Row);
    }

    return reading;
  }

  async getLatestReading(ctx: CatalogContext, deviceId: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT r.* FROM mrp_iot_readings r WHERE r.device_id = $1 ORDER BY r.recorded_at DESC LIMIT 1`,
      [deviceId],
    );
    return row ?? null;
  }

  // ── Alerts ──────────────────────────────────────────────────────────────

  async listAlerts(ctx: CatalogContext, query: ListIotAlertsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'a', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.device_id) { params.push(q.device_id); where.push(`a.device_id = $${params.length}`); }
    if (q.severity) { params.push(q.severity); where.push(`a.severity = $${params.length}`); }
    if (q.acknowledged !== undefined) {
      where.push(q.acknowledged ? `a.acknowledged_at IS NOT NULL` : `a.acknowledged_at IS NULL`);
    }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT a.*, d.name AS device_name
           FROM mrp_iot_alerts a
           JOIN mrp_iot_devices d ON d.id = a.device_id
         ${w}
         ORDER BY a.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_iot_alerts a ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async acknowledgeAlert(ctx: CatalogContext, alertId: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const userId = ctx.user?.sub ?? null;
    const params: unknown[] = [alertId, userId];
    const cf = companyFilter(scope, 'mrp_iot_alerts', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_iot_alerts SET acknowledged_at = now(), acknowledged_by = $2 WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`,
      params,
    );
    if (!row) throw new NotFoundException('Alert not found');
    return row;
  }

  async resolveAlert(ctx: CatalogContext, alertId: string, resolution?: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const userId = ctx.user?.sub ?? null;
    const params: unknown[] = [alertId, userId, resolution ?? null];
    const cf = companyFilter(scope, 'mrp_iot_alerts', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_iot_alerts SET resolved_at = now(), resolved_by = $2, resolution = $3 WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`,
      params,
    );
    if (!row) throw new NotFoundException('Alert not found');
    return row;
  }

  // ── Alert Rules ─────────────────────────────────────────────────────────

  async listAlertRules(ctx: CatalogContext, query: ListIotAlertRulesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const where: string[] = [];

    const q = query as unknown as Row;
    if (q.device_id) { params.push(q.device_id); where.push(`ar.device_id = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT ar.*, d.name AS device_name
           FROM mrp_iot_alert_rules ar
           JOIN mrp_iot_devices d ON d.id = ar.device_id
         ${w}
         ORDER BY ar.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_iot_alert_rules ar ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createAlertRule(ctx: CatalogContext, dto: CreateIotAlertRuleDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_iot_alert_rules
         (device_id, metric, operator, threshold, severity, cooldown_minutes,
          notify_user_id, active,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
       RETURNING *`,
      [
        d.device_id, d.metric, d.operator, d.threshold,
        d.severity ?? 'warning', d.cooldown_minutes ?? 5,
        d.notify_user_id ?? null, d.active ?? true,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateAlertRule(ctx: CatalogContext, id: string, dto: UpdateIotAlertRuleDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.device_id !== undefined) push('device_id', d.device_id);
    if (d.metric !== undefined) push('metric', d.metric);
    if (d.operator !== undefined) push('operator', d.operator);
    if (d.threshold !== undefined) push('threshold', d.threshold);
    if (d.severity !== undefined) push('severity', d.severity);
    if (d.cooldown_minutes !== undefined) push('cooldown_minutes', d.cooldown_minutes);
    if (d.notify_user_id !== undefined) push('notify_user_id', d.notify_user_id);
    if (d.active !== undefined) push('active', d.active);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_iot_alert_rules WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_iot_alert_rules', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_iot_alert_rules SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('Alert rule not found');
    return updated;
  }

  async deleteAlertRule(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_iot_alert_rules', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_iot_alert_rules WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new NotFoundException('Alert rule not found');
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private async checkAlertRules(
    ctx: CatalogContext,
    conn: { query(sql: string, params?: unknown[]): Promise<Row[]> },
    deviceId: string, metric: string, value: number, reading: Row,
  ) {
    const rules = await conn.query(
      `SELECT * FROM mrp_iot_alert_rules WHERE device_id = $1 AND metric = $2 AND active = true`,
      [deviceId, metric],
    );

    for (const rule of rules) {
      const op = rule.operator as string;
      const threshold = Number(rule.threshold);
      let triggered = false;

      if (op === '>' && value > threshold) triggered = true;
      else if (op === '>=' && value >= threshold) triggered = true;
      else if (op === '<' && value < threshold) triggered = true;
      else if (op === '<=' && value <= threshold) triggered = true;
      else if (op === '==' && value === threshold) triggered = true;
      else if (op === '!=' && value !== threshold) triggered = true;

      if (!triggered) continue;

      // Respect cooldown period
      const cooldown = Number(rule.cooldown_minutes ?? 5);
      const [recent] = await conn.query(
        `SELECT id FROM mrp_iot_alerts WHERE rule_id = $1 AND created_at > now() - ($2 || ' minutes')::interval LIMIT 1`,
        [rule.id, cooldown],
      );
      if (recent) continue;

      const [alert] = await conn.query(
        `INSERT INTO mrp_iot_alerts
           (device_id, rule_id, reading_id, metric, value, threshold, operator, severity, message,
            company_id, branch_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING *`,
        [
          deviceId, rule.id, reading.id, metric, value, threshold, op,
          rule.severity ?? 'warning',
          `${metric} = ${value} ${op} ${threshold}`,
          rule.company_id ?? null, rule.branch_id ?? null,
        ],
      );

      if (rule.notify_user_id) {
        try {
          await this.notifications.createNotification(ctx.tenantId, rule.notify_user_id as string, {
            type: 'manufacturing_iot_alert',
            title: `IoT Alert: ${metric} threshold exceeded`,
            message: `Device reading ${metric} = ${value} (${op} ${threshold})`,
            referenceId: alert.id as string,
            deep_link: '/manufacturing/iot/alerts',
          });
        } catch (err) {
          this.logger.warn(`Failed to send IoT alert notification: ${err}`);
        }
      }
    }
  }
}
