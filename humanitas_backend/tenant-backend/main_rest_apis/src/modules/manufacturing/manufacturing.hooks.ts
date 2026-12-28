import type { ModuleHooksService } from '../../common/modules/module-hooks.service';

/**
 * How Manufacturing plugs into the modules it builds on (rule 30). Products never imports
 * Manufacturing; Manufacturing answers Products' events instead.
 */
export function registerManufacturingHooks(hooks: ModuleHooksService): void {
  hooks.onVeto('product.archive', 'manufacturing', async ({ conn, productIds }) => {
    if (!productIds.length) return null;

    const activeBoms: { name: string }[] = await conn.query(
      `SELECT p.name FROM mrp_boms b JOIN products p ON p.id = b.product_id
        WHERE b.product_id = ANY($1::uuid[]) AND b.active = true
        ORDER BY p.name LIMIT 3`,
      [productIds],
    );
    if (activeBoms.length) {
      const list = activeBoms.map((r) => r.name).join(', ');
      return `Active Bill of Materials: ${list}. Archive the BoM in Manufacturing before archiving the product`;
    }

    const activeMos: { name: string; product_name: string }[] = await conn.query(
      `SELECT mo.name, p.name AS product_name FROM mrp_manufacturing_orders mo JOIN products p ON p.id = mo.product_id
        WHERE mo.product_id = ANY($1::uuid[]) AND mo.state NOT IN ('done', 'cancelled')
        ORDER BY mo.name LIMIT 3`,
      [productIds],
    );
    if (activeMos.length) {
      const list = activeMos.map((r) => `${r.name} (${r.product_name})`).join(', ');
      return `Open manufacturing orders: ${list}. Finish or cancel them before archiving the product`;
    }

    const componentBoms: { name: string }[] = await conn.query(
      `SELECT DISTINCT p.name FROM mrp_bom_lines bl
        JOIN mrp_boms b ON b.id = bl.bom_id
        JOIN products p ON p.id = b.product_id
       WHERE bl.product_id = ANY($1::uuid[]) AND b.active = true
       ORDER BY p.name LIMIT 3`,
      [productIds],
    );
    if (componentBoms.length) {
      const list = componentBoms.map((r) => r.name).join(', ');
      return `Used as a component in active BoMs: ${list}. Remove it from those BoMs first`;
    }

    return null;
  });
}
