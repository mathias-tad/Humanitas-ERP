"""
Unit tests for the sales tax calculator (AGENTS.md rules 8 and 28, docs/eims/EIMS_REFERENCE.md §4).
MoR's worked examples are the first tests; then rounding, line spreads and refusals.
Plain unittest, like the other engine formulas (`python -m unittest discover -s tests`).
"""
import unittest
from decimal import Decimal

from app.services.sales_tax_service import effective_tax_code, TaxInputError, calculate, line_problem


def money(totals, key):
    return Decimal(totals[key])


class TestMorWorkedExample(unittest.TestCase):
    LINE = {"quantity": 1, "unit_price": 100000, "excise_rate": 12, "discount_amount": 10000, "tax_code": "VAT15"}

    def test_b2b(self):
        r = calculate([self.LINE], "B2B")
        t = r["totals"]
        self.assertEqual(money(t, "total_excise"), Decimal("12000.00"))
        self.assertEqual(money(t, "taxable_total"), Decimal("102000.00"))
        self.assertEqual(money(t, "vat"), Decimal("15300.00"))
        self.assertEqual(money(t, "income_withholding"), Decimal("2700.00"))
        self.assertEqual(money(t, "grand_total"), Decimal("117300.00"))
        # 3% withholding is display only: never taken off the grand total.
        self.assertEqual(money(t, "amount_due"), Decimal("117300.00"))
        self.assertEqual(Decimal(r["lines"][0]["total"]), Decimal("117300.00"))

    def test_b2g_withholds_half_the_vat(self):
        t = calculate([self.LINE], "B2G")["totals"]
        self.assertEqual(money(t, "vat_withheld"), Decimal("7650.00"))
        self.assertEqual(money(t, "amount_due"), Decimal("109650.00"))

    def test_b2c_has_no_withholding(self):
        t = calculate([self.LINE], "B2C")["totals"]
        self.assertEqual(money(t, "income_withholding"), Decimal("0.00"))
        self.assertEqual(money(t, "vat_withheld"), Decimal("0.00"))


class TestRulesOfTheGuide(unittest.TestCase):
    def test_excise_is_taken_before_the_discount(self):
        t = calculate([{"quantity": 2, "unit_price": 50, "excise_rate": 10, "discount_percent": 20}])["totals"]
        # excise on 100 (not on 80) = 10; taxable = 100 - 20 + 10 = 90; VAT 13.50
        self.assertEqual(money(t, "total_excise"), Decimal("10.00"))
        self.assertEqual(money(t, "taxable_total"), Decimal("90.00"))
        self.assertEqual(money(t, "vat"), Decimal("13.50"))
        self.assertEqual(money(t, "grand_total"), Decimal("103.50"))

    def test_only_vat15_lines_are_taxable(self):
        r = calculate([
            {"quantity": 1, "unit_price": 100, "tax_code": "VAT15"},
            {"quantity": 1, "unit_price": 100, "tax_code": "VAT0"},
            {"quantity": 1, "unit_price": 100, "tax_code": "VATEX"},
        ])
        t = r["totals"]
        self.assertEqual(money(t, "taxable_total"), Decimal("100.00"))
        self.assertEqual(money(t, "non_taxable_total"), Decimal("200.00"))
        self.assertEqual(money(t, "vat"), Decimal("15.00"))
        self.assertEqual([Decimal(x["tax_amount"]) for x in r["lines"]], [Decimal("15.00"), Decimal("0.00"), Decimal("0.00")])

    def test_turnover_tax_lines(self):
        t = calculate([{"quantity": 1, "unit_price": 1000, "tax_code": "TOT2"}, {"quantity": 1, "unit_price": 100, "tax_code": "TOT10"}])["totals"]
        self.assertEqual(money(t, "turnover_tax"), Decimal("30.00"))
        self.assertEqual(money(t, "vat"), Decimal("0.00"))
        self.assertEqual(money(t, "grand_total"), Decimal("1130.00"))

    def test_totals_balance(self):
        t = calculate([
            {"quantity": "3.3333", "unit_price": "19.99", "discount_percent": "7.5", "excise_rate": 5},
            {"quantity": 1, "unit_price": "0.05", "tax_code": "VAT0"},
        ])["totals"]
        self.assertEqual(money(t, "total_amount") - money(t, "total_discount") + money(t, "total_excise"),
                         money(t, "taxable_total") + money(t, "non_taxable_total"))


class TestRounding(unittest.TestCase):
    def test_bankers_rounding_per_component(self):
        # MoR error 7012: amounts are rounded half to even (0.025 -> 0.02, 0.035 -> 0.04), never half-up.
        r = calculate([{"quantity": 1, "unit_price": "0.10", "discount_percent": 25}])
        self.assertEqual(Decimal(r["lines"][0]["discount_amount"]), Decimal("0.02"))
        r = calculate([{"quantity": 1, "unit_price": "0.10", "discount_percent": 35}])
        self.assertEqual(Decimal(r["lines"][0]["discount_amount"]), Decimal("0.04"))
        # 0.125 -> 0.12 and 0.135 -> 0.14 (the cases MoR's integrators test)
        self.assertEqual(Decimal(calculate([{"quantity": "0.125", "unit_price": 1, "tax_code": "VAT0"}])["lines"][0]["line_total"]), Decimal("0.12"))
        self.assertEqual(Decimal(calculate([{"quantity": "0.135", "unit_price": 1, "tax_code": "VAT0"}])["lines"][0]["line_total"]), Decimal("0.14"))

    def test_line_vat_adds_up_to_document_vat(self):
        lines = [{"quantity": 1, "unit_price": "0.33"} for _ in range(3)]
        r = calculate(lines)
        # taxable 0.99 -> VAT 0.1485 -> 0.15; lines 0.05 each (0.0495 rounded alone would also be 0.05, 3 x 0.05 = 0.15)
        self.assertEqual(sum(Decimal(x["tax_amount"]) for x in r["lines"]), Decimal(r["totals"]["vat"]))
        lines = [{"quantity": 1, "unit_price": "0.10"} for _ in range(7)]
        r = calculate(lines)
        # taxable 0.70 -> VAT 0.105 -> 0.10 (half to even); seven lines of 0.015 each cannot all round to 0.02
        self.assertEqual(Decimal(r["totals"]["vat"]), Decimal("0.10"))
        self.assertEqual(sum(Decimal(x["tax_amount"]) for x in r["lines"]), Decimal("0.10"))

    def test_empty_document(self):
        t = calculate([])["totals"]
        self.assertEqual(money(t, "grand_total"), Decimal("0.00"))


class TestRefusals(unittest.TestCase):
    def test_problems(self):
        self.assertIsNone(line_problem({"quantity": 1, "unit_price": 1}))
        self.assertIn("greater than zero", line_problem({"quantity": 0, "unit_price": 1}))
        self.assertIn("4 decimals", line_problem({"quantity": "1.00001", "unit_price": 1}))
        self.assertIn("negative", line_problem({"quantity": 1, "unit_price": -1}))
        self.assertIn("between 0 and 100", line_problem({"quantity": 1, "unit_price": 1, "discount_percent": 101}))
        self.assertIn("Unknown tax code", line_problem({"quantity": 1, "unit_price": 1, "tax_code": "GST"}))

    def test_fixed_discount_with_percent_zero_is_taken_to_the_cent(self):
        # The ERP sends a fixed line discount as discount_amount with discount_percent 0.
        r = calculate([{"quantity": 3, "unit_price": "33.33", "discount_percent": 0, "discount_amount": "10.01", "tax_code": "VAT15"}])
        line = r["lines"][0]
        self.assertEqual(Decimal(line["discount_amount"]), Decimal("10.01"))
        self.assertEqual(Decimal(line["pre_tax_value"]), Decimal("89.98"))

    def test_discount_above_line_total(self):
        with self.assertRaises(TaxInputError):
            calculate([{"quantity": 1, "unit_price": 10, "discount_amount": 11}])

    def test_unknown_transaction_type(self):
        with self.assertRaises(TaxInputError):
            calculate([], "B2X")


if __name__ == "__main__":
    unittest.main()


class TransactionTypeTest(unittest.TestCase):
    def test_every_mor_transaction_type_is_accepted(self):
        for tt in ("B2C", "B2B", "B2G", "G2C", "G2B", "G2G", "EXP"):
            calculate([{"quantity": 1, "unit_price": 100}], tt)
        with self.assertRaises(TaxInputError):
            calculate([{"quantity": 1, "unit_price": 100}], "XYZ")

    def test_exports_and_government_sales_to_businesses_and_consumers_are_zero_rated(self):
        lines = [{"quantity": 1, "unit_price": 1000, "tax_code": "VAT15"}, {"quantity": 1, "unit_price": 500, "tax_code": "TOT2"},
                 {"quantity": 1, "unit_price": 200, "tax_code": "VATEX"}]
        for tt in ("EXP", "G2B", "G2C"):
            r = calculate(lines, tt)
            self.assertEqual([x["tax_code"] for x in r["lines"]], ["VAT0", "VAT0", "VATEX"])
            self.assertEqual(Decimal(r["totals"]["tax_amount"]), Decimal("0.00"))
            self.assertEqual(Decimal(r["totals"]["grand_total"]), Decimal("1700.00"))
            self.assertEqual(Decimal(r["totals"]["vat_withheld"]), Decimal("0.00"))
        # G2G keeps VAT; only B2G withholds half of it.
        r = calculate(lines, "G2G")
        self.assertEqual(Decimal(r["totals"]["vat"]), Decimal("150.00"))
        self.assertEqual(Decimal(r["totals"]["vat_withheld"]), Decimal("0.00"))
        self.assertEqual(effective_tax_code("VAT15", "B2B"), "VAT15")
