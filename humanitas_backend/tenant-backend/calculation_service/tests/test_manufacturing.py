"""
Unit tests for the manufacturing cost roll-up engine (AGENTS.md rule 8, rule 15).

Tests cover BoM cost roll-up (material + labour + overhead) and MO actual cost.
Every figure is rounded to 2 dp half-up (rule 24.7).
"""
import unittest

from app.services.manufacturing_service import ManufacturingService


class TestBomCostRollup(unittest.TestCase):
    def test_empty_bom(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=1, components=[], operations=[], overhead_rate=0,
        )
        self.assertEqual(result["material_cost"], 0.0)
        self.assertEqual(result["labour_cost"], 0.0)
        self.assertEqual(result["overhead_cost"], 0.0)
        self.assertEqual(result["total_cost"], 0.0)

    def test_material_only(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=1,
            components=[
                {"product_id": "a", "quantity": 2, "unit_cost": 10.0, "scrap_rate": 0},
                {"product_id": "b", "quantity": 3, "unit_cost": 5.0, "scrap_rate": 0},
            ],
            operations=[],
            overhead_rate=0,
        )
        self.assertEqual(result["material_cost"], 35.0)
        self.assertEqual(result["labour_cost"], 0.0)
        self.assertEqual(result["total_cost"], 35.0)
        self.assertEqual(len(result["component_costs"]), 2)
        self.assertEqual(result["component_costs"][0]["line_cost"], 20.0)
        self.assertEqual(result["component_costs"][1]["line_cost"], 15.0)

    def test_scrap_rate_increases_effective_qty(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=1,
            components=[
                {"product_id": "a", "quantity": 10, "unit_cost": 5.0, "scrap_rate": 10},
            ],
            operations=[],
            overhead_rate=0,
        )
        self.assertEqual(result["component_costs"][0]["effective_quantity"], 11.0)
        self.assertEqual(result["material_cost"], 55.0)

    def test_labour_cost_from_operations(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=1,
            components=[],
            operations=[
                {"work_center_id": "wc1", "duration_minutes": 60, "cost_per_hour": 50.0},
                {"work_center_id": "wc2", "duration_minutes": 30, "cost_per_hour": 80.0},
            ],
            overhead_rate=0,
        )
        self.assertEqual(result["labour_cost"], 90.0)
        self.assertEqual(result["operation_costs"][0]["operation_cost"], 50.0)
        self.assertEqual(result["operation_costs"][1]["operation_cost"], 40.0)

    def test_overhead_on_labour(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=1,
            components=[],
            operations=[
                {"work_center_id": "wc1", "duration_minutes": 60, "cost_per_hour": 100.0},
            ],
            overhead_rate=15,
        )
        self.assertEqual(result["labour_cost"], 100.0)
        self.assertEqual(result["overhead_cost"], 15.0)
        self.assertEqual(result["total_cost"], 115.0)

    def test_full_bom_rollup(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=1,
            components=[
                {"product_id": "wood", "quantity": 5, "unit_cost": 12.50, "scrap_rate": 5},
                {"product_id": "screws", "quantity": 20, "unit_cost": 0.25, "scrap_rate": 0},
            ],
            operations=[
                {"work_center_id": "cutting", "duration_minutes": 45, "cost_per_hour": 60.0},
                {"work_center_id": "assembly", "duration_minutes": 30, "cost_per_hour": 40.0},
            ],
            overhead_rate=10,
        )
        self.assertEqual(result["component_costs"][0]["effective_quantity"], 5.25)
        self.assertEqual(result["component_costs"][0]["line_cost"], 65.63)
        self.assertEqual(result["component_costs"][1]["line_cost"], 5.0)
        self.assertEqual(result["material_cost"], 70.63)
        self.assertEqual(result["operation_costs"][0]["operation_cost"], 45.0)
        self.assertEqual(result["operation_costs"][1]["operation_cost"], 20.0)
        self.assertEqual(result["labour_cost"], 65.0)
        self.assertEqual(result["overhead_cost"], 6.5)
        self.assertEqual(result["total_cost"], 142.13)

    def test_zero_bom_quantity_treated_as_one(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=0,
            components=[{"product_id": "a", "quantity": 1, "unit_cost": 10.0, "scrap_rate": 0}],
            operations=[],
            overhead_rate=0,
        )
        self.assertEqual(result["material_cost"], 10.0)

    def test_rounding_half_up(self):
        result = ManufacturingService.bom_cost_rollup(
            bom_quantity=1,
            components=[
                {"product_id": "a", "quantity": 1, "unit_cost": 10.005, "scrap_rate": 0},
            ],
            operations=[],
            overhead_rate=0,
        )
        self.assertEqual(result["material_cost"], 10.01)


class TestMoActualCost(unittest.TestCase):
    def test_empty_mo(self):
        result = ManufacturingService.mo_actual_cost(
            consume_lines=[], work_order_times=[], overhead_rate=0,
        )
        self.assertEqual(result["total_cost"], 0.0)

    def test_material_consumption(self):
        result = ManufacturingService.mo_actual_cost(
            consume_lines=[
                {"quantity_consumed": 10, "unit_cost": 5.0},
                {"quantity_consumed": 3, "unit_cost": 20.0},
            ],
            work_order_times=[],
            overhead_rate=0,
        )
        self.assertEqual(result["material_cost"], 110.0)
        self.assertEqual(result["total_cost"], 110.0)

    def test_labour_and_overhead(self):
        result = ManufacturingService.mo_actual_cost(
            consume_lines=[],
            work_order_times=[
                {"duration_minutes": 120, "cost_per_hour": 50.0},
            ],
            overhead_rate=20,
        )
        self.assertEqual(result["labour_cost"], 100.0)
        self.assertEqual(result["overhead_cost"], 20.0)
        self.assertEqual(result["total_cost"], 120.0)

    def test_full_actual_cost(self):
        result = ManufacturingService.mo_actual_cost(
            consume_lines=[
                {"quantity_consumed": 5.25, "unit_cost": 12.50},
                {"quantity_consumed": 20, "unit_cost": 0.25},
            ],
            work_order_times=[
                {"duration_minutes": 50, "cost_per_hour": 60.0},
                {"duration_minutes": 35, "cost_per_hour": 40.0},
            ],
            overhead_rate=10,
        )
        self.assertEqual(result["material_cost"], 70.63)
        self.assertEqual(result["labour_cost"], 73.33)
        self.assertEqual(result["overhead_cost"], 7.33)
        self.assertEqual(result["total_cost"], 151.29)


if __name__ == "__main__":
    unittest.main()
