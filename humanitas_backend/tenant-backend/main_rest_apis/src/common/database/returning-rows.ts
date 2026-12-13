import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';

/**
 * UPDATE/DELETE ... RETURNING answer with their rows everywhere.
 *
 * TypeORM's Postgres driver answers a raw UPDATE or DELETE with `[rows, affectedCount]` even when
 * the statement has RETURNING, while SELECT and INSERT answer with the rows. About 85 places in
 * the code read the result as rows (`result[0].id`, `for (const r of result)`, `if (claimed.length)`),
 * so they got the row list as one "row" and the count as another: saved records came back wrong,
 * "claim this row once" guards never stopped a second run (payments cancelled twice, a stock
 * count or return approved twice, a subscription period invoiced twice) and loops sent nothing.
 *
 * This makes a raw query with RETURNING answer with its rows, like INSERT ... RETURNING already
 * does. Statements without RETURNING keep `[[], affectedCount]` (code that reads the affected
 * count keeps working), and TypeORM's own structured calls (entities, query builder) are not
 * touched.
 */

/** The rows of a raw query result when the statement has RETURNING; the result unchanged otherwise. */
export function rowsOfReturning<T = unknown>(sql: string, result: T): T {
  if (
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number' &&
    /\bRETURNING\b/i.test(sql)
  ) {
    return result[0] as unknown as T;
  }
  return result;
}

const PATCHED = Symbol.for('humanitas.returningRows');

/** Installs the behaviour once per process (safe to call more than once). */
export function installReturningRows(): void {
  const proto = PostgresQueryRunner.prototype as any;
  if (proto[PATCHED]) return;
  const original = proto.query;
  proto.query = async function patchedQuery(query: string, parameters?: unknown[], useStructuredResult = false) {
    const result = await original.call(this, query, parameters, useStructuredResult);
    return useStructuredResult ? result : rowsOfReturning(String(query ?? ''), result);
  };
  proto[PATCHED] = true;
}

/** For tests: undo the installation. */
export function uninstallReturningRowsForTests(original: unknown): void {
  const proto = PostgresQueryRunner.prototype as any;
  proto.query = original;
  delete proto[PATCHED];
}
