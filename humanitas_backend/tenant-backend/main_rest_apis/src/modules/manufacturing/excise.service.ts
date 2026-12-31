import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;
interface Queryable { query(sql: string, params?: unknown[]): Promise<any[]> }

const roundHalfUp = (n: number, decimals: number): number => {
  const f = 10 ** decimals;
  return Math.round(n * f + Number.EPSILON) / f;
};

@Injectable()
export class ExciseService {
  constructor(
    private readonly db: DatabaseService,
    private readonly hooks: ModuleHooksService,
  ) {}

  async effectiveExciseRate(conn: Queryable, productId: string): Promise<number> {
    const [p] = await conn.query(
      `SELECT p.excise_rate AS product_rate, pc.excise_rate AS category_rate
         FROM products p
         LEFT JOIN product_categories pc ON pc.id = p.category_id
        WHERE p.id = $1`,
      [productId],
    );
    if (!p) return 0;
    const rate = p.product_rate ?? p.category_rate ?? 0;
    return Number(rate);
  }

  computeExcise(quantity: number, unitCost: number, exciseRate: number): number {
    if (exciseRate <= 0 || quantity <= 0 || unitCost <= 0) return 0;
    return roundHalfUp(quantity * unitCost * exciseRate / 100, 2);
  }

  async recordProduceLineExcise(
    conn: Queryable, produceLineId: string, exciseRate: number, exciseAmount: number,
  ): Promise<void> {
    await conn.query(
      `UPDATE mrp_produce_lines SET excise_rate = $2, excise_amount = $3 WHERE id = $1`,
      [produceLineId, exciseRate, exciseAmount],
    );
  }

  async updateMoExciseTotal(conn: Queryable, moId: string): Promise<number> {
    const [{ total }] = await conn.query(
      `SELECT COALESCE(SUM(excise_amount), 0)::numeric(14,2) AS total FROM mrp_produce_lines WHERE mo_id = $1`,
      [moId],
    );
    const exciseTotal = Number(total);
    await conn.query(
      `UPDATE mrp_manufacturing_orders SET excise_amount = $2 WHERE id = $1`,
      [moId, exciseTotal],
    );
    return exciseTotal;
  }

  /**
   * Tells the Accounting bridge (mrp_account) to book the excise of a production step: Dr Excise
   * tax on production (5190) / Cr Excise tax payable (2220), the company's default accounts.
   * Without Accounting nothing is posted and the order keeps its excise figures.
   */
  async postExciseJournal(
    ctx: CatalogContext,
    mo: Row,
    exciseAmount: number,
    produceLineId: string,
  ): Promise<void> {
    if (exciseAmount <= 0) return;
    await this.hooks.notify('manufacturing.excise.posted', {
      tenantId: ctx.tenantId,
      moId: mo.id as string,
      moName: String(mo.name ?? ''),
      produceLineId,
      exciseAmount,
      companyId: (mo.company_id as string | null) ?? null,
      branchId: (mo.branch_id as string | null) ?? null,
      userId: ctx.user?.sub ?? null,
    });
  }
}
