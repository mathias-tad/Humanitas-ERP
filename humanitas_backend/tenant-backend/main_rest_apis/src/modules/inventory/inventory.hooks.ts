import type { HookConnection, ModuleHooksService } from '../../common/modules/module-hooks.service';
import { revaluationAmount } from './costing.rules';

/**
 * How Inventory plugs into the modules it builds on (rule 30). Products never imports Inventory;
 * Inventory answers Products' events instead.
 */
export function registerInventoryHooks(hooks: ModuleHooksService): void {
  // A product (or a variant of it) still holding stock cannot be archived: count or move it out first.
  hooks.onVeto('product.archive', 'inventory', async ({ conn, productIds }) => {
    if (!productIds.length) return null;
    const rows: { name: string; quantity: string }[] = await conn.query(
      `SELECT p.name, sum(q.quantity)::text AS quantity
         FROM inventory_quants q JOIN products p ON p.id = q.product_id
        WHERE q.product_id = ANY($1::uuid[])
        GROUP BY p.id, p.name HAVING sum(q.quantity) <> 0
        ORDER BY p.name LIMIT 3`,
      [productIds],
    );
    if (!rows.length) return null;
    const list = rows.map((r) => `${r.name} (${Number(r.quantity)})`).join(', ');
    return `Still in stock: ${list}. Deliver, move or adjust it out in Inventory before archiving`;
  });

  // Standard costing (featureslist §2): a new cost price revalues the stock of a product kept at standard.
  hooks.on('product.cost_changed', 'inventory', async ({ conn, ctx, productId, oldCost, newCost }) => {
    await revalueStandardStock(conn, productId, oldCost, newCost, ctx.user?.sub ?? null);
  });
}

/**
 * Revalues the stock of a product valued at standard cost after its standard changed: one
 * revaluation row per warehouse holding it (in storage or on the road), and the stock's unit cost
 * becomes the new standard. Products valued by FIFO or AVCO are left alone. Returns the rows written.
 */
export async function revalueStandardStock(
  conn: HookConnection, productId: string, oldCost: number, newCost: number, actorId: string | null,
): Promise<number> {
  const [config] = await conn.query(
    `SELECT COALESCE(c.costing_method, s.default_costing_method, 'fifo') AS method
       FROM products p
       LEFT JOIN inventory_product_config c ON c.product_id = p.id
       LEFT JOIN LATERAL (
         SELECT st.default_costing_method FROM inventory_settings st
          WHERE st.company_id = p.company_id OR st.company_id IS NULL
          ORDER BY (st.company_id IS NULL) LIMIT 1
       ) s ON true
      WHERE p.id = $1`,
    [productId],
  );
  if (String(config?.method ?? 'fifo') !== 'standard') return 0;
  return conn.transaction(async (m) => {
    const held: { warehouse_id: string | null; company_id: string | null; branch_id: string | null; quantity: string }[] = await m.query(
      `SELECT l.warehouse_id, w.company_id, w.branch_id, sum(q.quantity)::text AS quantity
         FROM inventory_quants q
         JOIN inventory_locations l ON l.id = q.location_id
         LEFT JOIN inventory_warehouses w ON w.id = l.warehouse_id
        WHERE q.product_id = $1 AND l.usage IN ('internal', 'transit') AND q.owner_id IS NULL
        GROUP BY l.warehouse_id, w.company_id, w.branch_id
       HAVING sum(q.quantity) <> 0`,
      [productId],
    );
    let written = 0;
    for (const h of held) {
      const amount = revaluationAmount(Number(h.quantity), oldCost, newCost);
      if (amount === null) continue;
      await m.query(
        `INSERT INTO inventory_cost_variances (kind, product_id, warehouse_id, quantity, standard_cost, actual_cost, amount, company_id, branch_id, created_by)
         VALUES ('revaluation', $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [productId, h.warehouse_id, Number(h.quantity), newCost, oldCost, amount, h.company_id, h.branch_id, actorId],
      );
      written += 1;
    }
    await m.query(`UPDATE inventory_quants SET unit_cost = $2 WHERE product_id = $1 AND owner_id IS NULL`, [productId, newCost]);
    return written;
  });
}
