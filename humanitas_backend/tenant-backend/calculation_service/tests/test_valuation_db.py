"""
Valuation engine against a real PostgreSQL tenant database (AGENTS.md rule 8).

Runs only when VALUATION_TEST_DB_URL points at a database that has every tenant migration applied,
e.g. postgresql+asyncpg://postgres@/tenant_test?host=/tmp&port=5544. Otherwise it is skipped, so
the plain `python -m unittest discover -s tests` run needs no database.

Checks that each valued move leaves rows keyed by its move_id whose values add up to what the
goods cost (inbound +, outbound -), that a move is never consumed twice, and that AVCO products
leave at the average.
"""
import asyncio
import os
import unittest
import uuid
from decimal import Decimal

URL = os.environ.get("VALUATION_TEST_DB_URL")


@unittest.skipUnless(URL, "VALUATION_TEST_DB_URL not set")
class TestValuationDb(unittest.TestCase):
    def run_async(self, coro):
        return asyncio.run(coro)

    async def _with_engine(self, fn):
        from sqlalchemy import text
        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

        from app.services import valuation_service as vs

        engine = create_async_engine(URL)
        maker = async_sessionmaker(engine, expire_on_commit=False)

        async def session_for(_tenant):
            return maker()

        original = vs.db_manager.get_tenant_session
        vs.db_manager.get_tenant_session = session_for
        try:
            async with maker() as s:
                uom = (await s.execute(text("SELECT id FROM uoms LIMIT 1"))).scalar()
                pid = (await s.execute(text(
                    "INSERT INTO products (name, uom_id, purchase_uom_id, sales_uom_id, item_code) "
                    "VALUES ('Valuation test', :u, :u, :u, :c) RETURNING id"), {"u": uom, "c": "VT" + uuid.uuid4().hex[:8]})).scalar()
                await s.commit()
            async def new_move():
                async with maker() as s:
                    mid = (await s.execute(text(
                        "INSERT INTO inventory_moves (move_type, product_id, quantity, state) VALUES ('adjustment', :p, 1, 'done') RETURNING id"),
                        {"p": pid})).scalar()
                    await s.commit()
                return str(mid)

            self.new_move = new_move
            async with maker() as s:
                self.loc = str((await s.execute(text(
                    "INSERT INTO inventory_locations (code, name, usage) VALUES (:c, 'Valuation test', 'internal') RETURNING id"),
                    {"c": "VT" + uuid.uuid4().hex[:6]})).scalar())
                await s.commit()
            return await fn(vs.ValuationService("t"), maker, str(pid), text)
        finally:
            vs.db_manager.get_tenant_session = original
            await engine.dispose()

    @staticmethod
    async def move_value(maker, text, move_id):
        async with maker() as s:
            return (await s.execute(text("SELECT COALESCE(SUM(value), 0) FROM inventory_valuation_layers WHERE move_id = :m"), {"m": move_id})).scalar()

    def test_fifo_moves_carry_their_value_and_are_consumed_once(self):
        async def body(svc, maker, pid, text):
            m1, m2, m3 = [await self.new_move() for _ in range(3)]
            await svc.process([
                {"move_id": m1, "product_id": pid, "to_location_id": self.loc, "quantity": 10, "unit_cost": 10},
                {"move_id": m2, "product_id": pid, "to_location_id": self.loc, "quantity": 10, "unit_cost": 20},
            ])
            out = {"move_id": m3, "product_id": pid, "from_location_id": self.loc, "quantity": 15, "unit_cost": 0}
            await svc.process([out])
            await svc.process([out])  # sent again: nothing more is consumed
            self.assertEqual(await self.move_value(maker, text, m1), Decimal("100"))
            self.assertEqual(await self.move_value(maker, text, m3), Decimal("-200"))  # 10x10 + 5x20
            async with maker() as s:
                left = (await s.execute(text("SELECT SUM(remaining_qty), SUM(remaining_value) FROM inventory_valuation_layers WHERE product_id = :p"), {"p": pid})).one()
            self.assertEqual((left[0], left[1]), (Decimal("5"), Decimal("100")))

        self.run_async(self._with_engine(body))

    def test_avco_leaves_at_the_average_and_negative_tail_is_valued(self):
        async def body(svc, maker, pid, text):
            async with maker() as s:
                await s.execute(text("INSERT INTO inventory_product_config (product_id, costing_method) VALUES (:p, 'avco') ON CONFLICT (product_id) DO UPDATE SET costing_method = 'avco'"), {"p": pid})
                await s.commit()
            a, b, c, n = [await self.new_move() for _ in range(4)]
            await svc.process([
                {"move_id": a, "product_id": pid, "to_location_id": self.loc, "quantity": 10, "unit_cost": 10},
                {"move_id": b, "product_id": pid, "to_location_id": self.loc, "quantity": 10, "unit_cost": 30},
            ])
            await svc.process([{"move_id": c, "product_id": pid, "from_location_id": self.loc, "quantity": 5, "unit_cost": 0}])
            self.assertEqual(await self.move_value(maker, text, c), Decimal("-100"))  # average 20
            # 15 left at average 20; sell 18: 15 covered (300) + 3 short at the average 20 (60).
            await svc.process([{"move_id": n, "product_id": pid, "from_location_id": self.loc, "quantity": 18, "unit_cost": 0}])
            self.assertEqual(await self.move_value(maker, text, n), Decimal("-360"))
            async with maker() as s:
                left = (await s.execute(text("SELECT SUM(remaining_qty), SUM(remaining_value) FROM inventory_valuation_layers WHERE product_id = :p"), {"p": pid})).one()
            self.assertEqual((left[0], left[1]), (Decimal("-3"), Decimal("-60")))

        self.run_async(self._with_engine(body))


if __name__ == "__main__":
    unittest.main()
