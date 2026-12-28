"""
Manufacturing cost roll-up service (AGENTS.md rule 8, featureslist §38).

Rolls up the total cost of a Bill of Materials: material cost (component quantities * unit cost),
labour cost (operation durations * work center hourly rate) and overhead (a percentage on labour).
Used by the BoM cost report and the MO actual-cost calculation.
"""
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional

TWO = Decimal("0.01")


def _dec(v: Any) -> Decimal:
    if v is None:
        return Decimal(0)
    return Decimal(str(v))


def _round2(v: Decimal) -> Decimal:
    return v.quantize(TWO, rounding=ROUND_HALF_UP)


class BomComponent:
    def __init__(self, product_id: str, quantity: float, unit_cost: float, scrap_rate: float = 0):
        self.product_id = product_id
        self.quantity = _dec(quantity)
        self.unit_cost = _dec(unit_cost)
        self.scrap_rate = _dec(scrap_rate)


class BomOperation:
    def __init__(self, work_center_id: str, duration_minutes: float, cost_per_hour: float):
        self.work_center_id = work_center_id
        self.duration_minutes = _dec(duration_minutes)
        self.cost_per_hour = _dec(cost_per_hour)


class CostRollupResult:
    def __init__(self):
        self.material_cost = Decimal(0)
        self.labour_cost = Decimal(0)
        self.overhead_cost = Decimal(0)
        self.total_cost = Decimal(0)
        self.component_costs: List[Dict[str, Any]] = []
        self.operation_costs: List[Dict[str, Any]] = []

    def to_dict(self) -> Dict[str, Any]:
        return {
            "material_cost": float(self.material_cost),
            "labour_cost": float(self.labour_cost),
            "overhead_cost": float(self.overhead_cost),
            "total_cost": float(self.total_cost),
            "component_costs": self.component_costs,
            "operation_costs": self.operation_costs,
        }


class ManufacturingService:

    @staticmethod
    def bom_cost_rollup(
        bom_quantity: float,
        components: List[Dict[str, Any]],
        operations: List[Dict[str, Any]],
        overhead_rate: float = 0,
    ) -> Dict[str, Any]:
        result = CostRollupResult()
        bom_qty = _dec(bom_quantity) if _dec(bom_quantity) > 0 else Decimal(1)

        for comp in components:
            c = BomComponent(
                product_id=comp.get("product_id", ""),
                quantity=comp.get("quantity", 0),
                unit_cost=comp.get("unit_cost", 0),
                scrap_rate=comp.get("scrap_rate", 0),
            )
            effective_qty = c.quantity * (Decimal(1) + c.scrap_rate / Decimal(100))
            line_cost = _round2(effective_qty * c.unit_cost)
            result.material_cost += line_cost
            result.component_costs.append({
                "product_id": c.product_id,
                "quantity": float(c.quantity),
                "effective_quantity": float(_round2(effective_qty)),
                "unit_cost": float(c.unit_cost),
                "line_cost": float(line_cost),
            })

        for op in operations:
            o = BomOperation(
                work_center_id=op.get("work_center_id", ""),
                duration_minutes=op.get("duration_minutes", 0),
                cost_per_hour=op.get("cost_per_hour", 0),
            )
            hours = o.duration_minutes / Decimal(60)
            op_cost = _round2(hours * o.cost_per_hour)
            result.labour_cost += op_cost
            result.operation_costs.append({
                "work_center_id": o.work_center_id,
                "duration_minutes": float(o.duration_minutes),
                "cost_per_hour": float(o.cost_per_hour),
                "operation_cost": float(op_cost),
            })

        result.material_cost = _round2(result.material_cost)
        result.labour_cost = _round2(result.labour_cost)
        oh_rate = _dec(overhead_rate)
        result.overhead_cost = _round2(result.labour_cost * oh_rate / Decimal(100))
        result.total_cost = _round2(result.material_cost + result.labour_cost + result.overhead_cost)

        return result.to_dict()

    @staticmethod
    def mo_actual_cost(
        consume_lines: List[Dict[str, Any]],
        work_order_times: List[Dict[str, Any]],
        overhead_rate: float = 0,
    ) -> Dict[str, Any]:
        """Actual cost of a completed or in-progress manufacturing order."""
        material = Decimal(0)
        for line in consume_lines:
            qty = _dec(line.get("quantity_consumed", 0))
            cost = _dec(line.get("unit_cost", 0))
            material += _round2(qty * cost)

        labour = Decimal(0)
        for wo in work_order_times:
            minutes = _dec(wo.get("duration_minutes", 0))
            rate = _dec(wo.get("cost_per_hour", 0))
            labour += _round2(minutes / Decimal(60) * rate)

        material = _round2(material)
        labour = _round2(labour)
        overhead = _round2(labour * _dec(overhead_rate) / Decimal(100))
        total = _round2(material + labour + overhead)

        return {
            "material_cost": float(material),
            "labour_cost": float(labour),
            "overhead_cost": float(overhead),
            "total_cost": float(total),
        }
