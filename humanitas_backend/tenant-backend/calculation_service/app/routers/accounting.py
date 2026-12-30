"""
Accounting financial report endpoints (AGENTS.md rule 8, Stage 9).

The tenant-backend POSTs report requests; this handler runs the SQL aggregations
and returns structured results. Auth via x-internal-service-key header when configured.
"""
import os
from typing import List, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

from app.services.accounting_service import AccountingReportService

router = APIRouter()


def _assert_internal(x_internal_service_key: Optional[str]) -> None:
    secret = os.getenv("INTERNAL_SERVICE_SECRET", "")
    if not secret:
        return
    if not x_internal_service_key or x_internal_service_key != secret:
        raise HTTPException(status_code=403, detail="Invalid or missing internal service key")


class TrialBalanceRequest(BaseModel):
    tenant_id: str
    date_from: Optional[str] = None
    date_to: str
    company_ids: Optional[List[str]] = None
    branch_ids: Optional[List[str]] = None


class PnlRequest(BaseModel):
    tenant_id: str
    date_from: str
    date_to: str
    company_ids: Optional[List[str]] = None
    branch_ids: Optional[List[str]] = None


class BalanceSheetRequest(BaseModel):
    tenant_id: str
    date_to: str
    company_ids: Optional[List[str]] = None
    branch_ids: Optional[List[str]] = None


class EbitdaRequest(BaseModel):
    tenant_id: str
    date_from: str
    date_to: str
    company_ids: Optional[List[str]] = None
    branch_ids: Optional[List[str]] = None
    depreciation_account_codes: Optional[List[str]] = None
    amortization_account_codes: Optional[List[str]] = None
    interest_account_codes: Optional[List[str]] = None
    tax_account_codes: Optional[List[str]] = None


class CashFlowRequest(BaseModel):
    tenant_id: str
    date_from: str
    date_to: str
    company_ids: Optional[List[str]] = None
    branch_ids: Optional[List[str]] = None


class ConsolidatedRequest(BaseModel):
    tenant_id: str
    date_to: str
    company_ids: Optional[List[str]] = None


class EliminationsRequest(BaseModel):
    tenant_id: str
    date_from: Optional[str] = None
    date_to: str
    company_ids: Optional[List[str]] = None


@router.post("/trial-balance")
async def trial_balance(
    request: TrialBalanceRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    _assert_internal(x_internal_service_key)
    svc = AccountingReportService(request.tenant_id)
    return await svc.trial_balance(request.date_from, request.date_to, request.company_ids, request.branch_ids)


@router.post("/profit-and-loss")
async def profit_and_loss(
    request: PnlRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    _assert_internal(x_internal_service_key)
    svc = AccountingReportService(request.tenant_id)
    return await svc.profit_and_loss(request.date_from, request.date_to, request.company_ids, request.branch_ids)


@router.post("/balance-sheet")
async def balance_sheet(
    request: BalanceSheetRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    _assert_internal(x_internal_service_key)
    svc = AccountingReportService(request.tenant_id)
    return await svc.balance_sheet(request.date_to, request.company_ids, request.branch_ids)


@router.post("/ebitda")
async def ebitda(
    request: EbitdaRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    _assert_internal(x_internal_service_key)
    svc = AccountingReportService(request.tenant_id)
    return await svc.ebitda(
        request.date_from, request.date_to, request.company_ids, request.branch_ids,
        request.depreciation_account_codes, request.amortization_account_codes,
        request.interest_account_codes, request.tax_account_codes,
    )


@router.post("/cash-flow")
async def cash_flow(
    request: CashFlowRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    _assert_internal(x_internal_service_key)
    svc = AccountingReportService(request.tenant_id)
    return await svc.cash_flow(request.date_from, request.date_to, request.company_ids, request.branch_ids)


@router.post("/consolidated")
async def consolidated(
    request: ConsolidatedRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    _assert_internal(x_internal_service_key)
    svc = AccountingReportService(request.tenant_id)
    return await svc.consolidated_trial_balance(request.date_to, request.company_ids)


@router.post("/intercompany-eliminations")
async def intercompany_eliminations(
    request: EliminationsRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    _assert_internal(x_internal_service_key)
    svc = AccountingReportService(request.tenant_id)
    return await svc.intercompany_eliminations(request.date_from, request.date_to, request.company_ids)
