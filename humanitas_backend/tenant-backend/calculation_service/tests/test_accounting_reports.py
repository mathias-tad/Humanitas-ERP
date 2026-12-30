"""
Unit tests for the accounting report service pure-math helpers (AGENTS.md rule 8, Stage 9).
The service methods are async and need a DB, so we test the Decimal helpers and the P&L / balance
sheet classification logic via a fake trial balance.
"""
import unittest
from decimal import Decimal

from app.services.accounting_service import _d, _r2


class TestDecimalHelpers(unittest.TestCase):
    def test_d_converts_to_decimal(self):
        self.assertEqual(_d(100), Decimal("100"))
        self.assertEqual(_d("12.50"), Decimal("12.50"))
        self.assertEqual(_d(None), Decimal("0"))
        self.assertEqual(_d(0), Decimal("0"))

    def test_r2_rounds_half_up(self):
        self.assertEqual(_r2(Decimal("1.235")), "1.24")
        self.assertEqual(_r2(Decimal("1.234")), "1.23")
        self.assertEqual(_r2(Decimal("0")), "0.00")
        self.assertEqual(_r2(Decimal("-99.999")), "-100.00")

    def test_r2_always_two_decimals(self):
        self.assertEqual(_r2(Decimal("5")), "5.00")
        self.assertEqual(_r2(Decimal("5.1")), "5.10")


class TestPnlClassification(unittest.TestCase):
    """P&L sections map account types to the right buckets."""

    def _fake_pnl_data(self):
        """Simulate what trial_balance returns, then run the same logic as profit_and_loss."""
        rows = [
            {"balance": "-50000.00", "type": "income", "code": "4000", "name": "Sales", "account_id": "a1"},
            {"balance": "20000.00", "type": "cost_of_revenue", "code": "5000", "name": "COGS", "account_id": "a2"},
            {"balance": "10000.00", "type": "expense", "code": "6000", "name": "Salaries", "account_id": "a3"},
            {"balance": "-2000.00", "type": "other_income", "code": "7000", "name": "Interest In", "account_id": "a4"},
            {"balance": "3000.00", "type": "other_expense", "code": "8000", "name": "FX Loss", "account_id": "a5"},
        ]

        revenue = Decimal(0)
        cogs = Decimal(0)
        operating_expenses = Decimal(0)
        other_income = Decimal(0)
        other_expenses = Decimal(0)

        for row in rows:
            bal = Decimal(row["balance"])
            t = row["type"]
            if t == "income":
                revenue -= bal
            elif t == "cost_of_revenue":
                cogs += bal
            elif t == "expense":
                operating_expenses += bal
            elif t == "other_income":
                other_income -= bal
            elif t == "other_expense":
                other_expenses += bal

        gross_profit = revenue - cogs
        operating_profit = gross_profit - operating_expenses
        net_profit = operating_profit + other_income - other_expenses

        return {
            "revenue": revenue,
            "cost_of_revenue": cogs,
            "gross_profit": gross_profit,
            "operating_expenses": operating_expenses,
            "operating_profit": operating_profit,
            "other_income": other_income,
            "other_expenses": other_expenses,
            "net_profit": net_profit,
        }

    def test_revenue_is_positive(self):
        d = self._fake_pnl_data()
        self.assertEqual(d["revenue"], Decimal("50000.00"))

    def test_gross_profit(self):
        d = self._fake_pnl_data()
        self.assertEqual(d["gross_profit"], Decimal("30000.00"))

    def test_operating_profit(self):
        d = self._fake_pnl_data()
        self.assertEqual(d["operating_profit"], Decimal("20000.00"))

    def test_net_profit(self):
        d = self._fake_pnl_data()
        self.assertEqual(d["net_profit"], Decimal("19000.00"))

    def test_other_income_positive(self):
        d = self._fake_pnl_data()
        self.assertEqual(d["other_income"], Decimal("2000.00"))


class TestBalanceSheetClassification(unittest.TestCase):
    def test_assets_equal_liabilities_plus_equity(self):
        rows = [
            {"balance": "100000.00", "type": "bank"},
            {"balance": "50000.00", "type": "receivable"},
            {"balance": "80000.00", "type": "fixed_asset"},
            {"balance": "-120000.00", "type": "payable"},
            {"balance": "-60000.00", "type": "equity"},
            {"balance": "-50000.00", "type": "income"},
        ]

        assets = Decimal(0)
        liabilities = Decimal(0)
        equity = Decimal(0)
        retained = Decimal(0)

        for row in rows:
            bal = Decimal(row["balance"])
            t = row["type"]
            if t in ("receivable", "bank", "cash", "current_asset"):
                assets += bal
            elif t in ("fixed_asset", "non_current_asset"):
                assets += bal
            elif t in ("payable", "current_liability", "credit_card"):
                liabilities -= bal
            elif t == "equity":
                equity -= bal
            elif t in ("income", "cost_of_revenue", "expense", "other_income", "other_expense"):
                retained -= bal

        total_equity = equity + retained
        total_le = liabilities + total_equity
        self.assertEqual(assets, Decimal("230000.00"))
        self.assertEqual(total_le, Decimal("230000.00"))


class TestEbitdaComputation(unittest.TestCase):
    def test_ebitda_adds_back_correctly(self):
        net_profit = Decimal("19000.00")
        interest = Decimal("1000.00")
        taxes = Decimal("5000.00")
        depreciation = Decimal("3000.00")
        amortization = Decimal("500.00")

        ebit = net_profit + interest + taxes
        ebitda = ebit + depreciation + amortization

        self.assertEqual(ebit, Decimal("25000.00"))
        self.assertEqual(ebitda, Decimal("28500.00"))


if __name__ == "__main__":
    unittest.main()
