import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { errorMessage } from '../../common/errors';
import { withDependencies } from '../../common/modules/module-manifest';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseService } from '../database/database.service';
import { LedgerService } from '../accounting/ledger.service';
import { cents, fromCents, type EntryLine } from '../accounting/accounting.rules';

type Row = Record<string, unknown>;
const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class MrpAccountBridgeService {
  private readonly logger = new Logger(MrpAccountBridgeService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly ledger: LedgerService,
    @Optional() @InjectRepository(Tenant) private readonly tenants?: Repository<Tenant>,
  ) {}

  async bridgeActive(tenantId: string): Promise<boolean> {
    if (!this.tenants) return true;
    const t = await this.tenants.findOne({ where: { id: tenantId } as any }).catch(() => null);
    const feats = (t?.enabled_features ?? []).map((f) => String(f).toLowerCase().trim()).filter(Boolean);
    if (!feats.length || feats.includes('*')) return true;
    const open = withDependencies(feats);
    return open.has('accounting') && open.has('manufacturing');
  }

  /** Post labour/overhead to WIP for each production step (materials are handled by stock-account). */
  async onOrderProduced(payload: HookEvents['manufacturing.order.produced']): Promise<void> {
    const { orderId, tenantId, quantity } = payload;
    if (!(await this.bridgeActive(tenantId))) return;

    try {
      const conn = (await this.db.getTenantConnectionById(tenantId)) as unknown as HookConnection;

      const [mo] = await conn.query(
        `SELECT mo.id, mo.name, mo.product_id, mo.quantity_produced, mo.company_id, mo.branch_id,
                p.name AS product_name
           FROM mrp_manufacturing_orders mo
           JOIN products p ON p.id = mo.product_id
          WHERE mo.id = $1`,
        [orderId],
      );
      if (!mo) return;

      const stepNumber = Number(mo.quantity_produced ?? 0);
      const previouslyPostedLabour = await this.previouslyPostedLabourCents(conn, orderId);

      const woRows: Row[] = await conn.query(
        `SELECT wo.duration_actual, wc.cost_per_hour
           FROM mrp_work_orders wo
           JOIN mrp_work_centers wc ON wc.id = wo.work_center_id
          WHERE wo.mo_id = $1 AND wo.state = 'done'`,
        [orderId],
      );
      const totalLabourCents = woRows.reduce(
        (sum, r) => sum + cents((Number(r.duration_actual ?? 0) / 60) * Number(r.cost_per_hour ?? 0)),
        0,
      );
      const newLabourCents = totalLabourCents - previouslyPostedLabour;

      if (newLabourCents <= 0) {
        this.logger.log(`MO ${mo.name} step ${stepNumber}: no new labour to post`);
        return;
      }

      const defaults = await this.ledger.defaults(conn, mo.company_id ?? null);
      const ref = `${mo.name}: production step (${quantity} units)`;
      const amount = Number(fromCents(newLabourCents));
      const lines: EntryLine[] = [
        { account_id: defaults.wip, debit: amount, credit: 0, label: `${ref} — labour` },
        { account_id: defaults.production_cost_absorbed, debit: 0, credit: amount, label: `${ref} — labour` },
      ];

      const version = `produced|${stepNumber}|${fromCents(newLabourCents)}`;

      await conn.transaction((m) =>
        this.ledger.record(m, {
          journalCode: 'STJ',
          date: today(),
          ref,
          companyId: mo.company_id ?? null,
          branchId: mo.branch_id ?? null,
          lines,
          source: { model: 'mrp_production_step', id: orderId, version },
          userId: null,
        }),
      );

      this.logger.log(`MO ${mo.name} step ${stepNumber} → WIP labour posted (${fromCents(newLabourCents)})`);
    } catch (e) {
      this.logger.error(`MRP-Account bridge failed for MO ${orderId} production step: ${errorMessage(e)}`);
    }
  }

  /**
   * Excise of a production step (Proclamation 1186/2020): Dr Excise tax on production (5190),
   * Cr Excise tax payable (2220). Once per produce line; reversed with the order's other entries
   * when it is cancelled. Never blocks production: a failure is logged.
   */
  async onExcise(payload: HookEvents['manufacturing.excise.posted']): Promise<void> {
    const { tenantId, moId, moName, produceLineId, exciseAmount, companyId, branchId, userId } = payload;
    if (!(exciseAmount > 0) || !(await this.bridgeActive(tenantId))) return;
    try {
      const conn = (await this.db.getTenantConnectionById(tenantId)) as unknown as HookConnection;
      const defaults = await this.ledger.defaults(conn, companyId ?? null);
      const expense = (defaults as Record<string, string | undefined>).excise_expense;
      if (!expense || !defaults.excise_payable) {
        throw new Error('Set the "Excise tax on production" (5190) and "Excise tax payable" (2220) default accounts (Accounting -> Settings)');
      }
      const amount = Number(fromCents(cents(exciseAmount)));
      const ref = `${moName}: excise on production`;
      await conn.transaction((m) =>
        this.ledger.record(m, {
          journalCode: 'STJ',
          date: today(),
          ref,
          companyId: companyId ?? null,
          branchId: branchId ?? null,
          lines: [
            { account_id: expense, debit: amount, credit: 0, label: ref },
            { account_id: defaults.excise_payable, debit: 0, credit: amount, label: ref },
          ],
          // The order is the source (so a cancelled order reverses it); the version keeps one entry per step.
          source: { model: 'mrp_excise', id: moId, version: `excise|${produceLineId}` },
          userId,
        }),
      );
      this.logger.log(`MO ${moName}: excise ${amount} posted`);
    } catch (e) {
      this.logger.error(`MRP-Account bridge: excise of MO ${moId} not posted: ${errorMessage(e)}`);
    }
  }

  /** Post remaining unposted labour and clear WIP via production variance when the MO is marked done. */
  async onOrderDone(payload: HookEvents['manufacturing.order.done']): Promise<void> {
    const { orderId, tenantId } = payload;
    if (!(await this.bridgeActive(tenantId))) return;

    try {
      const conn = (await this.db.getTenantConnectionById(tenantId)) as unknown as HookConnection;

      const [mo] = await conn.query(
        `SELECT mo.id, mo.name, mo.product_id, mo.quantity_produced, mo.company_id, mo.branch_id,
                mo.date_finished, p.name AS product_name
           FROM mrp_manufacturing_orders mo
           JOIN products p ON p.id = mo.product_id
          WHERE mo.id = $1`,
        [orderId],
      );
      if (!mo) return;

      const defaults = await this.ledger.defaults(conn, mo.company_id ?? null);
      const date = mo.date_finished ? new Date(mo.date_finished as string).toISOString().slice(0, 10) : today();

      const [existingDone] = await conn.query(
        `SELECT id FROM journal_entries WHERE source_model = 'mrp_manufacturing_order' AND source_id = $1
           AND state = 'posted' AND reversed_entry_id IS NULL AND reversed_by_id IS NULL LIMIT 1`,
        [orderId],
      );
      if (!existingDone) {
        const previouslyPostedLabour = await this.previouslyPostedLabourCents(conn, orderId);
        const woRows: Row[] = await conn.query(
          `SELECT wo.duration_actual, wc.cost_per_hour
             FROM mrp_work_orders wo
             JOIN mrp_work_centers wc ON wc.id = wo.work_center_id
            WHERE wo.mo_id = $1 AND wo.state = 'done'`,
          [orderId],
        );
        const totalLabourCents = woRows.reduce(
          (sum, r) => sum + cents((Number(r.duration_actual ?? 0) / 60) * Number(r.cost_per_hour ?? 0)),
          0,
        );
        const remainingLabourCents = totalLabourCents - previouslyPostedLabour;

        if (remainingLabourCents > 0) {
          const amount = Number(fromCents(remainingLabourCents));
          const ref = `${mo.name}: final labour — ${mo.product_name ?? 'manufactured goods'}`;
          const lines: EntryLine[] = [
            { account_id: defaults.wip, debit: amount, credit: 0, label: `${ref} — labour` },
            { account_id: defaults.production_cost_absorbed, debit: 0, credit: amount, label: `${ref} — labour` },
          ];
          await conn.transaction((m) =>
            this.ledger.record(m, {
              journalCode: 'STJ',
              date,
              ref,
              companyId: mo.company_id ?? null,
              branchId: mo.branch_id ?? null,
              lines,
              source: { model: 'mrp_manufacturing_order', id: orderId, version: `done|${fromCents(remainingLabourCents)}` },
              userId: null,
            }),
          );
          this.logger.log(`MO ${mo.name} done → remaining labour posted (${fromCents(remainingLabourCents)})`);
        }
      }

      const [existingVariance] = await conn.query(
        `SELECT id FROM journal_entries WHERE source_model = 'mrp_production_variance' AND source_id = $1
           AND state = 'posted' AND reversed_entry_id IS NULL AND reversed_by_id IS NULL LIMIT 1`,
        [orderId],
      );
      if (existingVariance) {
        this.logger.log(`MO ${mo.name} already has variance entry; skipped`);
        return;
      }

      const wipBalance = await this.wipBalanceCents(conn, orderId, defaults.wip);
      if (wipBalance === 0) {
        this.logger.log(`MO ${mo.name} done — WIP balance is zero, no variance to post`);
        return;
      }

      const absAmount = Number(fromCents(Math.abs(wipBalance)));
      const varianceRef = `${mo.name}: production variance — ${mo.product_name ?? 'manufactured goods'}`;
      const varianceLines: EntryLine[] = wipBalance > 0
        ? [
            { account_id: defaults.production_variance, debit: absAmount, credit: 0, label: varianceRef },
            { account_id: defaults.wip, debit: 0, credit: absAmount, label: varianceRef },
          ]
        : [
            { account_id: defaults.wip, debit: absAmount, credit: 0, label: varianceRef },
            { account_id: defaults.production_variance, debit: 0, credit: absAmount, label: varianceRef },
          ];

      await conn.transaction((m) =>
        this.ledger.record(m, {
          journalCode: 'STJ',
          date,
          ref: varianceRef,
          companyId: mo.company_id ?? null,
          branchId: mo.branch_id ?? null,
          lines: varianceLines,
          source: { model: 'mrp_production_variance', id: orderId, version: `done|${fromCents(Math.abs(wipBalance))}` },
          userId: null,
        }),
      );
      this.logger.log(`MO ${mo.name} done → production variance posted (${fromCents(wipBalance)})`);
    } catch (e) {
      this.logger.error(`MRP-Account bridge failed for MO ${orderId}: ${errorMessage(e)}`);
    }
  }

  /** Reverse all entries when a non-done MO is cancelled. */
  async onOrderCancelled(payload: HookEvents['manufacturing.order.cancelled']): Promise<void> {
    const { orderId, tenantId } = payload;
    if (!(await this.bridgeActive(tenantId))) return;

    try {
      const conn = (await this.db.getTenantConnectionById(tenantId)) as unknown as HookConnection;

      const [mo] = await conn.query(
        `SELECT name, state FROM mrp_manufacturing_orders WHERE id = $1`,
        [orderId],
      );
      if (!mo) return;

      if (mo.state === 'done') {
        this.logger.log(`MO ${mo.name} is done — reversal skipped (done orders cannot be cancelled)`);
        return;
      }

      const entries: Row[] = await conn.query(
        `SELECT id FROM journal_entries
          WHERE source_model IN ('mrp_production_step', 'mrp_manufacturing_order', 'mrp_production_variance', 'mrp_excise')
            AND source_id = $1
            AND state = 'posted' AND reversed_entry_id IS NULL AND reversed_by_id IS NULL`,
        [orderId],
      );

      for (const entry of entries) {
        await conn.transaction((m) =>
          this.ledger.reverse(m, entry.id as string, today(), `MO ${mo.name} cancelled`, null),
        );
      }

      if (entries.length) {
        this.logger.log(`MO ${mo.name} cancelled → reversed ${entries.length} journal entries`);
      }
    } catch (e) {
      this.logger.error(`MRP-Account bridge reversal failed for MO ${orderId}: ${errorMessage(e)}`);
    }
  }

  /** Net WIP balance (debits − credits) for a single manufacturing order. */
  private async wipBalanceCents(conn: HookConnection, orderId: string, wipAccountId: string): Promise<number> {
    const transferRows: Row[] = await conn.query(
      `SELECT transfer_id FROM mrp_produce_lines WHERE mo_id = $1 AND transfer_id IS NOT NULL
       UNION
       SELECT DISTINCT transfer_id FROM mrp_consume_lines WHERE mo_id = $1 AND transfer_id IS NOT NULL`,
      [orderId],
    );
    const transferIds = transferRows.map((r) => String(r.transfer_id));

    let moveIds: string[] = [];
    if (transferIds.length) {
      const moveRows: Row[] = await conn.query(
        `SELECT id FROM inventory_moves WHERE transfer_id = ANY($1::uuid[])`,
        [transferIds],
      );
      moveIds = moveRows.map((r) => String(r.id));
    }

    const rows: Row[] = await conn.query(
      `SELECT COALESCE(SUM(jl.debit - jl.credit), 0) AS balance
         FROM journal_entry_lines jl
         JOIN journal_entries je ON je.id = jl.journal_entry_id
        WHERE jl.account_id = $1
          AND je.state = 'posted' AND je.reversed_entry_id IS NULL AND je.reversed_by_id IS NULL
          AND (
            (je.source_model = 'mrp_production_step' AND je.source_id = $2)
            OR (je.source_model = 'mrp_manufacturing_order' AND je.source_id = $2)
            OR (je.source_model = 'stock_move' AND je.source_id = ANY($3::uuid[]))
          )`,
      [wipAccountId, orderId, moveIds],
    );
    return cents(Number(rows[0]?.balance ?? 0));
  }

  /** Previously posted labour cost (Dr WIP / Cr production_cost_absorbed entries). */
  private async previouslyPostedLabourCents(conn: HookConnection, orderId: string): Promise<number> {
    const rows: Row[] = await conn.query(
      `SELECT SUM(jl.debit) AS total
         FROM journal_entry_lines jl
         JOIN journal_entries je ON je.id = jl.journal_entry_id
        WHERE je.source_model = 'mrp_production_step' AND je.source_id = $1
          AND je.state = 'posted' AND je.reversed_entry_id IS NULL AND je.reversed_by_id IS NULL
          AND jl.debit > 0 AND jl.label LIKE '%labour%'`,
      [orderId],
    );
    return cents(Number(rows[0]?.total ?? 0));
  }
}
