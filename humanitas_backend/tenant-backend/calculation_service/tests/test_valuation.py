"""
Unit tests for the inventory valuation engine (AGENTS.md rule 8, featureslist §2).

The costing maths lives in the calculation service, so it is tested here exactly as the other
engine formulas are — plain unittest, which is how CI discovers these (`python -m unittest
discover -s tests`). Only the pure functions are exercised (no database): FIFO layer
consumption, AVCO averaging, and the inbound/outbound/internal direction rule. Money and
quantities use NUMERIC(18,4), so every figure is rounded to 4 dp half-up (rule 24.7).
"""
import unittest

from decimal import Decimal

from app.services.valuation_service import ValuationService, avco_average, avco_consume, fifo_consume


def d(x):
    return Decimal(str(x))


class TestFifoConsumption(unittest.TestCase):
    def test_consumes_oldest_layer_first(self):
        layers = [
            {"id": "old", "remaining_qty": d("10"), "remaining_value": d("100")},   # cost 10
            {"id": "new", "remaining_qty": d("10"), "remaining_value": d("200")},   # cost 20
        ]
        layers, consumed, overflow = fifo_consume(layers, d("5"))
        # 5 units come out of the oldest layer at cost 10.
        self.assertEqual(layers[0]["remaining_qty"], d("5"))
        self.assertEqual(layers[0]["remaining_value"], d("50"))
        self.assertEqual(layers[1]["remaining_qty"], d("10"))
        self.assertEqual(consumed, d("50"))
        self.assertEqual(overflow, d("0"))

    def test_spans_two_layers_pro_rata(self):
        layers = [
            {"id": "old", "remaining_qty": d("3"), "remaining_value": d("30")},   # cost 10
            {"id": "new", "remaining_qty": d("10"), "remaining_value": d("200")},  # cost 20
        ]
        _, consumed, overflow = fifo_consume(layers, d("5"))
        # 3 @ 10 + 2 @ 20 = 30 + 40 = 70
        self.assertEqual(consumed, d("70"))
        self.assertEqual(overflow, d("0"))

    def test_uncovered_tail_is_overflow_not_lost(self):
        layers = [
            {"id": "old", "remaining_qty": d("2"), "remaining_value": d("20")},
        ]
        _, consumed, overflow = fifo_consume(layers, d("5"))
        self.assertEqual(consumed, d("20"))   # only what the open layer held
        self.assertEqual(overflow, d("3"))     # the uncovered tail, recorded as negative stock


class TestAvcoAverage(unittest.TestCase):
    def test_weighted_average_across_layers(self):
        layers = [
            {"remaining_qty": d("10"), "remaining_value": d("100")},
            {"remaining_qty": d("10"), "remaining_value": d("200")},
        ]
        self.assertEqual(avco_average(layers), d("15.0000"))

    def test_folds_in_new_inbound(self):
        layers = [
            {"remaining_qty": d("10"), "remaining_value": d("100")},  # cost 10
        ]
        # Arrives: 10 more at cost 30 -> (100 + 300) / 20 = 20
        self.assertEqual(avco_average(layers, inbound_qty=10, inbound_value=300), d("20.0000"))

    def test_zero_quantity_returns_zero_not_error(self):
        self.assertEqual(avco_average([], inbound_qty=0, inbound_value=0), d("0"))


class TestAvcoConsumption(unittest.TestCase):
    def test_goods_leave_at_the_average_and_the_average_holds(self):
        layers = [
            {"remaining_qty": d("10"), "remaining_value": d("100")},  # cost 10
            {"remaining_qty": d("10"), "remaining_value": d("300")},  # cost 30
        ]
        layers, consumed, overflow = avco_consume(layers, d("5"))
        # Average 20: five units cost 100, and what is left still averages 20.
        self.assertEqual(consumed, d("100.0000"))
        self.assertEqual(overflow, d("0"))
        left_q = sum(l["remaining_qty"] for l in layers)
        left_v = sum(l["remaining_value"] for l in layers)
        self.assertEqual(left_q, d("15.0000"))
        self.assertEqual(left_v, d("300.0000"))

    def test_rounding_lands_on_the_last_layer_so_totals_are_exact(self):
        layers = [
            {"remaining_qty": d("3"), "remaining_value": d("10")},
            {"remaining_qty": d("3"), "remaining_value": d("10")},
            {"remaining_qty": d("3"), "remaining_value": d("10")},
        ]
        layers, consumed, _ = avco_consume(layers, d("1"))
        self.assertEqual(consumed, d("3.3333"))
        self.assertEqual(sum(l["remaining_value"] for l in layers), d("30") - consumed)
        self.assertEqual(sum(l["remaining_qty"] for l in layers), d("8"))

    def test_more_than_on_hand_overflows(self):
        layers = [{"remaining_qty": d("2"), "remaining_value": d("40")}]
        layers, consumed, overflow = avco_consume(layers, d("5"))
        self.assertEqual(consumed, d("40"))
        self.assertEqual(overflow, d("3.0000"))
        self.assertEqual(layers[0]["remaining_qty"], d("0"))

    def test_nothing_open(self):
        _, consumed, overflow = avco_consume([], d("4"))
        self.assertEqual((consumed, overflow), (d("0"), d("4.0000")))


class TestRounding(unittest.TestCase):
    def test_rounds_half_up_to_four_dp(self):
        # 100 / 3 = 33.333333... -> 33.3333 (4 dp)
        layers = [{"remaining_qty": d("3"), "remaining_value": d("100")}]
        self.assertEqual(avco_average(layers), d("33.3333"))


class TestMoveDirection(unittest.TestCase):
    def test_inbound(self):
        self.assertEqual(ValuationService.direction({"to_location_id": "loc"}), "inbound")

    def test_outbound(self):
        self.assertEqual(ValuationService.direction({"from_location_id": "loc"}), "outbound")

    def test_internal(self):
        self.assertEqual(ValuationService.direction({"from_location_id": "a", "to_location_id": "b"}), "internal")


if __name__ == "__main__":
    unittest.main()
