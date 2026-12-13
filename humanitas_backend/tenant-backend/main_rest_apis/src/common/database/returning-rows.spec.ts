import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';
import { installReturningRows, rowsOfReturning, uninstallReturningRowsForTests } from './returning-rows';

describe('UPDATE/DELETE ... RETURNING answer with their rows', () => {
  it('takes the rows out of [rows, affectedCount] only for statements with RETURNING', () => {
    expect(rowsOfReturning('UPDATE t SET a = 1 WHERE id = $1 RETURNING id', [[{ id: 'x' }], 1])).toEqual([{ id: 'x' }]);
    expect(rowsOfReturning('delete from t where id = $1 returning *', [[], 0])).toEqual([]);
    // No RETURNING: the affected count stays readable.
    expect(rowsOfReturning('UPDATE t SET a = 1', [[], 3])).toEqual([[], 3]);
    // SELECT and INSERT already answer with rows.
    expect(rowsOfReturning('INSERT INTO t (a) VALUES (1) RETURNING id', [{ id: 'y' }])).toEqual([{ id: 'y' }]);
    expect(rowsOfReturning('SELECT 1 AS n', [{ n: 1 }])).toEqual([{ n: 1 }]);
  });

  describe('installed on the Postgres query runner', () => {
    const proto = PostgresQueryRunner.prototype as any;
    const realQuery = proto.query;

    afterEach(() => uninstallReturningRowsForTests(realQuery));

    it('answers raw RETURNING queries with rows, leaves structured calls and counts alone, installs once', async () => {
      const driver = jest.fn(async (sql: string, _params?: unknown[], structured?: boolean) => {
        if (structured) return { records: [{ id: 'z' }], raw: [[{ id: 'z' }], 1] };
        return sql.includes('RETURNING') ? [[{ id: 'z' }], 1] : [[], 4];
      });
      uninstallReturningRowsForTests(driver);

      installReturningRows();
      installReturningRows(); // a second call must not wrap twice

      const claimed = await proto.query.call({}, `UPDATE subscriptions SET last_invoiced = $1 WHERE id = $2 AND last_invoiced < $1 RETURNING id`, ['2026-12', 's1']);
      expect(claimed).toEqual([{ id: 'z' }]);
      expect(claimed.length).toBe(1); // a "claim once" guard sees one row, not two entries

      expect(await proto.query.call({}, `UPDATE t SET a = 1`, [])).toEqual([[], 4]);
      expect(await proto.query.call({}, `UPDATE t SET a = 1 RETURNING id`, [], true)).toEqual({ records: [{ id: 'z' }], raw: [[{ id: 'z' }], 1] });
      expect(driver).toHaveBeenCalledTimes(3);
    });
  });
});
