"""
Sales tax calculator (AGENTS.md rules 8 and 28, docs/eims/EIMS_REFERENCE.md §4).

One calculator for quotations, sales orders, invoices, POS and the online store. It follows the
MoR tax guide in its mandatory order:

  1. line total    = unit price x quantity
  2. line excise   = line total x excise rate, BEFORE the discount
  3. line discount = line total x discount rate (per line, never one global percentage)
  4. totals        = sums of the line totals, discounts and excise
  5. taxable total = sum of (line total - discount + excise) over VAT15 lines; the rest
                     (VAT0, VATEX, TOT2, TOT10) is the non-taxable total
  6. VAT           = taxable total x 15%; TOT2 / TOT10 lines pay 2% / 10% turnover tax
  7. B2G only      : VAT withheld = VAT x 50%, a real deduction from what the seller receives
  8. 3% income withholding = (total amount - total discount) x 3%, display only (B2B and B2G)

Transaction types (MoR TransactionType): B2C, B2B, B2G, G2C, G2B, G2G and EXP. Exports (EXP) and a
government seller's sales to businesses and consumers (G2B, G2C) are zero-rated: every taxed line
(VAT15, TOT2, TOT10) is priced and returned as VAT0; exempt lines stay VATEX. This is what the live
MoR integration does (tewosERP pos_payload_builder _ZERO_VAT_TYPES).
  9. grand total   = total amount - total discount + total excise + VAT + turnover tax

Money is rounded once per component to 2 decimals with banker's rounding (half to even): MoR rejects
other roundings with error 7012 (rule 24.7, EIMS_REFERENCE.md §4). Totals are sums of rounded
parts. VAT is computed on the taxable total (as MoR's tax guide does) and spread over the VAT lines
by largest remainder, so the line taxes always add up to the VAT on the document.

Pure functions only: the router hands the lines in and gets the figures back; nothing here reads
or writes the database.
"""
from decimal import Decimal, ROUND_HALF_EVEN, ROUND_DOWN
from typing import Dict, List, Optional

_CENT = Decimal("0.01")
_QTY = Decimal("0.0001")

VAT_RATE = Decimal("15")
TURNOVER_RATES = {"TOT2": Decimal("2"), "TOT10": Decimal("10")}
TAX_CODES = ("VAT15", "VAT0", "VATEX", "TOT2", "TOT10")
TRANSACTION_TYPES = ("B2C", "B2B", "B2G", "G2C", "G2B", "G2G", "EXP")
ZERO_RATED_TYPES = ("EXP", "G2B", "G2C")
B2G_VAT_WITHHOLDING = Decimal("50")
INCOME_WITHHOLDING = Decimal("3")


class TaxInputError(ValueError):
    """A line the calculator cannot price (shown to the person as it is)."""


def d(value) -> Decimal:
    if value is None or value == "":
        return Decimal("0")
    try:
        return Decimal(str(value))
    except Exception as exc:  # noqa: BLE001 - any unparsable number is an input error
        raise TaxInputError(f"Not a number: {value!r}") from exc


def money(value) -> Decimal:
    return d(value).quantize(_CENT, rounding=ROUND_HALF_EVEN)


def _pct(amount: Decimal, rate: Decimal) -> Decimal:
    return money(amount * rate / Decimal("100"))


def _spread(total: Decimal, weights: List[Decimal]) -> List[Decimal]:
    """Split `total` over the weights in cents so the parts add up exactly (largest remainder)."""
    base = sum(weights, Decimal("0"))
    if not weights:
        return []
    if base == 0:
        return [Decimal("0.00") for _ in weights]
    cents = int((total / _CENT).to_integral_value(rounding=ROUND_HALF_EVEN))
    raw = [w / base * cents for w in weights]
    floors = [int(r.to_integral_value(rounding=ROUND_DOWN)) for r in raw]
    left = cents - sum(floors)
    order = sorted(range(len(raw)), key=lambda i: (raw[i] - floors[i], -i), reverse=True)
    for i in order[:left]:
        floors[i] += 1
    return [(Decimal(c) * _CENT).quantize(_CENT) for c in floors]


def line_problem(line: Dict) -> Optional[str]:
    """Why one line cannot be priced, or None."""
    qty = d(line.get("quantity"))
    price = d(line.get("unit_price"))
    pct = d(line.get("discount_percent"))
    excise = d(line.get("excise_rate"))
    code = str(line.get("tax_code") or "VAT15")
    if qty <= 0:
        return "A line needs a quantity greater than zero"
    if qty != qty.quantize(_QTY):
        return "Quantities have at most 4 decimals"
    if price < 0:
        return "A unit price cannot be negative"
    if pct < 0 or pct > 100:
        return "A discount is between 0 and 100%"
    if excise < 0 or excise > 500:
        return "An excise rate is between 0 and 500%"
    if code not in TAX_CODES:
        return f"Unknown tax code {code}"
    if line.get("discount_amount") not in (None, "") and d(line.get("discount_amount")) < 0:
        return "A discount cannot be negative"
    return None


def effective_tax_code(code: str, transaction_type: str) -> str:
    """The tax code MoR gets for a line: zero-rated transaction types turn taxed lines into VAT0."""
    if transaction_type in ZERO_RATED_TYPES and code in ("VAT15", "TOT2", "TOT10"):
        return "VAT0"
    return code


def calculate(lines: List[Dict], transaction_type: str = "B2C") -> Dict:
    """
    Price every line and the document.

    Each line: quantity, unit_price, discount_percent (or discount_amount), excise_rate, tax_code.
    Returns {"lines": [...], "totals": {...}} with strings for every amount (exact decimals).
    """
    if transaction_type not in TRANSACTION_TYPES:
        raise TaxInputError(f"Unknown transaction type {transaction_type}")
    priced = []
    for i, line in enumerate(lines):
        problem = line_problem(line)
        if problem:
            raise TaxInputError(f"Line {i + 1}: {problem}")
        qty = d(line.get("quantity"))
        price = money(line.get("unit_price"))
        line_total = money(qty * price)
        excise = _pct(line_total, d(line.get("excise_rate")))
        if line.get("discount_amount") not in (None, "") and not d(line.get("discount_percent")):
            discount = money(line.get("discount_amount"))
        else:
            discount = _pct(line_total, d(line.get("discount_percent")))
        if discount > line_total:
            raise TaxInputError(f"Line {i + 1}: the discount is more than the line total")
        code = effective_tax_code(str(line.get("tax_code") or "VAT15"), transaction_type)
        priced.append({
            "line_total": line_total,
            "excise_amount": excise,
            "discount_amount": discount,
            "pre_tax_value": line_total - discount + excise,
            "tax_code": code,
        })

    total_amount = sum((p["line_total"] for p in priced), Decimal("0.00"))
    total_discount = sum((p["discount_amount"] for p in priced), Decimal("0.00"))
    total_excise = sum((p["excise_amount"] for p in priced), Decimal("0.00"))
    vat_lines = [i for i, p in enumerate(priced) if p["tax_code"] == "VAT15"]
    taxable_total = sum((priced[i]["pre_tax_value"] for i in vat_lines), Decimal("0.00"))
    non_taxable_total = sum((p["pre_tax_value"] for p in priced if p["tax_code"] != "VAT15"), Decimal("0.00"))

    vat = _pct(taxable_total, VAT_RATE)
    for i, share in zip(vat_lines, _spread(vat, [priced[i]["pre_tax_value"] for i in vat_lines])):
        priced[i]["tax_amount"] = share
    turnover = Decimal("0.00")
    for code, rate in TURNOVER_RATES.items():
        idx = [i for i, p in enumerate(priced) if p["tax_code"] == code]
        group_tax = _pct(sum((priced[i]["pre_tax_value"] for i in idx), Decimal("0.00")), rate)
        turnover += group_tax
        for i, share in zip(idx, _spread(group_tax, [priced[i]["pre_tax_value"] for i in idx])):
            priced[i]["tax_amount"] = share
    for p in priced:
        p.setdefault("tax_amount", Decimal("0.00"))
        p["total"] = p["pre_tax_value"] + p["tax_amount"]

    vat_withheld = _pct(vat, B2G_VAT_WITHHOLDING) if transaction_type == "B2G" else Decimal("0.00")
    income_withholding = (
        _pct(total_amount - total_discount, INCOME_WITHHOLDING) if transaction_type in ("B2B", "B2G") else Decimal("0.00")
    )
    grand_total = total_amount - total_discount + total_excise + vat + turnover
    totals = {
        "total_amount": total_amount,
        "total_discount": total_discount,
        "total_excise": total_excise,
        "taxable_total": taxable_total,
        "non_taxable_total": non_taxable_total,
        "untaxed_amount": total_amount - total_discount + total_excise,
        "vat": vat,
        "turnover_tax": turnover,
        "tax_amount": vat + turnover,
        "grand_total": grand_total,
        "vat_withheld": vat_withheld,
        "amount_due": grand_total - vat_withheld,
        "income_withholding": income_withholding,
    }
    assert totals["untaxed_amount"] == taxable_total + non_taxable_total
    return {
        "lines": [{k: (str(v) if isinstance(v, Decimal) else v) for k, v in p.items()} for p in priced],
        "totals": {k: str(v) for k, v in totals.items()},
        "transaction_type": transaction_type,
    }
