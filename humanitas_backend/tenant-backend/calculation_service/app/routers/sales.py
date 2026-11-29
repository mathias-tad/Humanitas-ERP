"""
Sales tax endpoint (AGENTS.md rules 8 and 28).

The tenant-backend sends the lines of a quotation, sales order or invoice and gets every line's
excise, discount, tax and total back, with the document totals, computed in the MoR order by
app/services/sales_tax_service.py. Nothing is read or written here: the caller stores the figures.

Auth: like /api/inventory/valuation, when INTERNAL_SERVICE_SECRET is set the request must carry the
matching `x-internal-service-key`; unset, the endpoint is open (local / dev deployments).
"""
import os
from typing import List, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

from app.services.sales_tax_service import TaxInputError, calculate

router = APIRouter()


class TaxLine(BaseModel):
    quantity: "float | str" = 0
    unit_price: "float | str" = 0
    discount_percent: "float | str | None" = None
    discount_amount: "float | str | None" = None
    excise_rate: "float | str | None" = None
    tax_code: Optional[str] = "VAT15"


class TaxRequest(BaseModel):
    transaction_type: str = "B2C"
    lines: List[TaxLine] = []


def _assert_internal(x_internal_service_key: Optional[str]) -> None:
    """Fail closed when a shared secret is configured and the key is missing or wrong."""
    secret = os.getenv("INTERNAL_SERVICE_SECRET", "")
    if not secret:
        return
    if not x_internal_service_key or x_internal_service_key != secret:
        raise HTTPException(status_code=403, detail="Invalid or missing internal service key")


@router.post("/taxes")
async def taxes(
    request: TaxRequest,
    x_internal_service_key: Optional[str] = Header(default=None, alias="x-internal-service-key"),
):
    """Excise, discounts, VAT / turnover tax, B2G withholding and totals for a sales document."""
    _assert_internal(x_internal_service_key)
    if len(request.lines) > 999:
        # MoR accepts at most 999 lines on one document.
        raise HTTPException(status_code=422, detail="A document has at most 999 lines")
    try:
        return calculate([line.model_dump() for line in request.lines], request.transaction_type)
    except TaxInputError as e:
        raise HTTPException(status_code=422, detail=str(e))
