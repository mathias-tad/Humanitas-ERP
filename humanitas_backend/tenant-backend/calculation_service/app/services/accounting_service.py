"""
Accounting financial reports — trial balance, P&L, balance sheet, EBITDA, cash flow,
consolidated statements and inter-company elimination (AGENTS.md rule 8, Stage 9).

All heavy aggregation lives here so the NestJS layer does no financial arithmetic.
Money is stored in cents in journal_items (debit/credit); results are returned as
Decimal strings to avoid floating-point drift.
"""
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List, Optional, Tuple

from sqlalchemy import text

from app.database import db_manager

_Q2 = Decimal("0.01")


def _d(v) -> Decimal:
    return Decimal(str(v if v is not None else 0))


def _r2(v: Decimal) -> str:
    return str(v.quantize(_Q2, rounding=ROUND_HALF_UP))


class AccountingReportService:
    def __init__(self, tenant_id: str):
        self.tenant_id = tenant_id

    async def _conn(self):
        return await db_manager.get_tenant_session(self.tenant_id)

    # ── Trial balance ───────────────────────────────────────────────────────

    async def trial_balance(
        self, date_from: Optional[str], date_to: str,
        company_ids: Optional[List[str]] = None,
        branch_ids: Optional[List[str]] = None,
    ) -> List[dict]:
        async with await self._conn() as session:
            where = ["je.state = 'posted'", "je.date <= :date_to"]
            params: dict = {"date_to": date_to}
            if date_from:
                where.append("je.date >= :date_from")
                params["date_from"] = date_from
            if company_ids:
                where.append("je.company_id = ANY(:company_ids)")
                params["company_ids"] = company_ids
            if branch_ids:
                where.append("je.branch_id = ANY(:branch_ids)")
                params["branch_ids"] = branch_ids
            w = " AND ".join(where)
            rows = await session.execute(text(f"""
                SELECT a.id, a.code, a.name, a.type,
                       COALESCE(SUM(ji.debit), 0)  AS total_debit,
                       COALESCE(SUM(ji.credit), 0) AS total_credit
                  FROM journal_items ji
                  JOIN journal_entries je ON je.id = ji.entry_id
                  JOIN account_accounts a ON a.id = ji.account_id
                 WHERE {w}
                 GROUP BY a.id, a.code, a.name, a.type
                 ORDER BY a.code
            """), params)
            result = []
            for r in rows:
                debit = _d(r.total_debit)
                credit = _d(r.total_credit)
                balance = debit - credit
                result.append({
                    "account_id": str(r.id), "code": r.code, "name": r.name, "type": r.type,
                    "debit": _r2(debit), "credit": _r2(credit), "balance": _r2(balance),
                })
            return result

    # ── P&L (income statement) ──────────────────────────────────────────────

    async def profit_and_loss(
        self, date_from: str, date_to: str,
        company_ids: Optional[List[str]] = None,
        branch_ids: Optional[List[str]] = None,
    ) -> dict:
        tb = await self.trial_balance(date_from, date_to, company_ids, branch_ids)
        revenue = Decimal(0)
        cogs = Decimal(0)
        operating_expenses = Decimal(0)
        other_income = Decimal(0)
        other_expenses = Decimal(0)
        lines: List[dict] = []

        for row in tb:
            bal = Decimal(row["balance"])
            t = row["type"]
            if t == "income":
                revenue -= bal
                lines.append({**row, "section": "revenue"})
            elif t == "cost_of_revenue":
                cogs += bal
                lines.append({**row, "section": "cost_of_revenue"})
            elif t == "expense":
                operating_expenses += bal
                lines.append({**row, "section": "operating_expenses"})
            elif t == "other_income":
                other_income -= bal
                lines.append({**row, "section": "other_income"})
            elif t == "other_expense":
                other_expenses += bal
                lines.append({**row, "section": "other_expenses"})

        gross_profit = revenue - cogs
        operating_profit = gross_profit - operating_expenses
        net_profit = operating_profit + other_income - other_expenses

        return {
            "date_from": date_from, "date_to": date_to,
            "revenue": _r2(revenue), "cost_of_revenue": _r2(cogs),
            "gross_profit": _r2(gross_profit),
            "operating_expenses": _r2(operating_expenses),
            "operating_profit": _r2(operating_profit),
            "other_income": _r2(other_income),
            "other_expenses": _r2(other_expenses),
            "net_profit": _r2(net_profit),
            "lines": lines,
        }

    # ── Balance sheet ───────────────────────────────────────────────────────

    async def balance_sheet(
        self, date_to: str,
        company_ids: Optional[List[str]] = None,
        branch_ids: Optional[List[str]] = None,
    ) -> dict:
        tb = await self.trial_balance(None, date_to, company_ids, branch_ids)
        assets = Decimal(0)
        current_assets = Decimal(0)
        non_current_assets = Decimal(0)
        liabilities = Decimal(0)
        current_liabilities = Decimal(0)
        non_current_liabilities = Decimal(0)
        equity = Decimal(0)
        retained = Decimal(0)
        lines: List[dict] = []

        for row in tb:
            bal = Decimal(row["balance"])
            t = row["type"]
            if t in ("receivable", "bank", "cash", "current_asset"):
                current_assets += bal
                assets += bal
                lines.append({**row, "section": "current_assets"})
            elif t in ("fixed_asset", "non_current_asset"):
                non_current_assets += bal
                assets += bal
                lines.append({**row, "section": "non_current_assets"})
            elif t in ("payable", "current_liability", "credit_card"):
                current_liabilities -= bal
                liabilities -= bal
                lines.append({**row, "section": "current_liabilities"})
            elif t == "non_current_liability":
                non_current_liabilities -= bal
                liabilities -= bal
                lines.append({**row, "section": "non_current_liabilities"})
            elif t == "equity":
                equity -= bal
                lines.append({**row, "section": "equity"})
            elif t in ("income", "cost_of_revenue", "expense", "other_income", "other_expense"):
                retained -= bal

        total_equity = equity + retained

        return {
            "date_to": date_to,
            "current_assets": _r2(current_assets),
            "non_current_assets": _r2(non_current_assets),
            "total_assets": _r2(assets),
            "current_liabilities": _r2(current_liabilities),
            "non_current_liabilities": _r2(non_current_liabilities),
            "total_liabilities": _r2(liabilities),
            "equity": _r2(equity),
            "retained_earnings": _r2(retained),
            "total_equity": _r2(total_equity),
            "total_liabilities_and_equity": _r2(liabilities + total_equity),
            "lines": lines,
        }

    # ── EBITDA ──────────────────────────────────────────────────────────────

    async def ebitda(
        self, date_from: str, date_to: str,
        company_ids: Optional[List[str]] = None,
        branch_ids: Optional[List[str]] = None,
        depreciation_account_codes: Optional[List[str]] = None,
        amortization_account_codes: Optional[List[str]] = None,
        interest_account_codes: Optional[List[str]] = None,
        tax_account_codes: Optional[List[str]] = None,
    ) -> dict:
        pnl = await self.profit_and_loss(date_from, date_to, company_ids, branch_ids)
        net_profit = Decimal(pnl["net_profit"])

        async with await self._conn() as session:
            dep_codes = depreciation_account_codes or []
            amor_codes = amortization_account_codes or []
            int_codes = interest_account_codes or []
            tax_codes = tax_account_codes or []

            async def _sum_codes(codes: List[str]) -> Decimal:
                if not codes:
                    return Decimal(0)
                where_parts = ["je.state = 'posted'", "je.date >= :d1", "je.date <= :d2", "a.code = ANY(:codes)"]
                p: dict = {"d1": date_from, "d2": date_to, "codes": codes}
                if company_ids:
                    where_parts.append("je.company_id = ANY(:cids)")
                    p["cids"] = company_ids
                if branch_ids:
                    where_parts.append("je.branch_id = ANY(:bids)")
                    p["bids"] = branch_ids
                r = await session.execute(text(f"""
                    SELECT COALESCE(SUM(ji.debit - ji.credit), 0) AS total
                      FROM journal_items ji
                      JOIN journal_entries je ON je.id = ji.entry_id
                      JOIN account_accounts a ON a.id = ji.account_id
                     WHERE {" AND ".join(where_parts)}
                """), p)
                return _d(r.scalar())

            depreciation = await _sum_codes(dep_codes)
            amortization = await _sum_codes(amor_codes)
            interest = await _sum_codes(int_codes)
            taxes = await _sum_codes(tax_codes)

        ebit = net_profit + interest + taxes
        ebitda = ebit + depreciation + amortization

        return {
            "date_from": date_from, "date_to": date_to,
            "net_profit": _r2(net_profit),
            "interest": _r2(interest),
            "taxes": _r2(taxes),
            "ebit": _r2(ebit),
            "depreciation": _r2(depreciation),
            "amortization": _r2(amortization),
            "ebitda": _r2(ebitda),
        }

    # ── Cash flow statement (indirect method) ──────────────────────────────

    async def cash_flow(
        self, date_from: str, date_to: str,
        company_ids: Optional[List[str]] = None,
        branch_ids: Optional[List[str]] = None,
    ) -> dict:
        pnl = await self.profit_and_loss(date_from, date_to, company_ids, branch_ids)
        net_profit = Decimal(pnl["net_profit"])

        async with await self._conn() as session:
            scope_where = ["je.state = 'posted'", "je.date >= :d1", "je.date <= :d2"]
            params: dict = {"d1": date_from, "d2": date_to}
            if company_ids:
                scope_where.append("je.company_id = ANY(:cids)")
                params["cids"] = company_ids
            if branch_ids:
                scope_where.append("je.branch_id = ANY(:bids)")
                params["bids"] = branch_ids
            w = " AND ".join(scope_where)

            rows = await session.execute(text(f"""
                SELECT a.type,
                       COALESCE(SUM(ji.debit - ji.credit), 0) AS net_movement
                  FROM journal_items ji
                  JOIN journal_entries je ON je.id = ji.entry_id
                  JOIN account_accounts a ON a.id = ji.account_id
                 WHERE {w}
                 GROUP BY a.type
            """), params)
            movements: Dict[str, Decimal] = {}
            for r in rows:
                movements[r.type] = _d(r.net_movement)

        depreciation = movements.get("fixed_asset", Decimal(0)) + movements.get("non_current_asset", Decimal(0))
        receivables_change = -(movements.get("receivable", Decimal(0)))
        payables_change = movements.get("payable", Decimal(0)) + movements.get("current_liability", Decimal(0))
        inventory_change = -(movements.get("current_asset", Decimal(0)))

        operating = net_profit + depreciation + receivables_change + payables_change + inventory_change
        investing = -(movements.get("fixed_asset", Decimal(0)) + movements.get("non_current_asset", Decimal(0)))
        financing = movements.get("non_current_liability", Decimal(0)) + movements.get("equity", Decimal(0))
        net_change = operating + investing + financing

        return {
            "date_from": date_from, "date_to": date_to,
            "net_profit": _r2(net_profit),
            "depreciation_add_back": _r2(depreciation),
            "receivables_change": _r2(receivables_change),
            "payables_change": _r2(payables_change),
            "inventory_change": _r2(inventory_change),
            "operating_activities": _r2(operating),
            "investing_activities": _r2(investing),
            "financing_activities": _r2(financing),
            "net_cash_change": _r2(net_change),
        }

    # ── Consolidated statements ─────────────────────────────────────────────

    async def consolidated_trial_balance(
        self, date_to: str,
        company_ids: Optional[List[str]] = None,
    ) -> List[dict]:
        return await self.trial_balance(None, date_to, company_ids, None)

    async def intercompany_eliminations(
        self, date_from: Optional[str], date_to: str,
        company_ids: Optional[List[str]] = None,
    ) -> List[dict]:
        async with await self._conn() as session:
            where = ["je.state = 'posted'", "je.date <= :date_to"]
            params: dict = {"date_to": date_to}
            if date_from:
                where.append("je.date >= :date_from")
                params["date_from"] = date_from
            if company_ids:
                where.append("je.company_id = ANY(:company_ids)")
                params["company_ids"] = company_ids
            w = " AND ".join(where)

            rows = await session.execute(text(f"""
                SELECT a.code, a.name, a.type,
                       ji.partner_id,
                       je.company_id,
                       COALESCE(SUM(ji.debit), 0) AS debit,
                       COALESCE(SUM(ji.credit), 0) AS credit
                  FROM journal_items ji
                  JOIN journal_entries je ON je.id = ji.entry_id
                  JOIN account_accounts a ON a.id = ji.account_id
                 WHERE {w}
                   AND a.type IN ('receivable', 'payable')
                   AND ji.partner_id IS NOT NULL
                 GROUP BY a.code, a.name, a.type, ji.partner_id, je.company_id
                 ORDER BY a.code
            """), params)

            entries = []
            for r in rows:
                bal = _d(r.debit) - _d(r.credit)
                entries.append({
                    "account_code": r.code, "account_name": r.name, "type": r.type,
                    "partner_id": str(r.partner_id), "company_id": str(r.company_id),
                    "debit": _r2(_d(r.debit)), "credit": _r2(_d(r.credit)), "balance": _r2(bal),
                })
            return entries
