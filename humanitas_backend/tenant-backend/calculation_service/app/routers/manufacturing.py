"""
Manufacturing cost calculation endpoints (AGENTS.md rule 8, featureslist §38).
"""
import os

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from typing import Any, Dict, List, Optional

from app.services.manufacturing_service import ManufacturingService

router = APIRouter()


class ComponentInput(BaseModel):
    product_id: str = ""
    quantity: float = 0
    unit_cost: float = 0
    scrap_rate: float = 0


class OperationInput(BaseModel):
    work_center_id: str = ""
    duration_minutes: float = 0
    cost_per_hour: float = 0


class BomCostRequest(BaseModel):
    tenant_id: str
    bom_quantity: float = 1
    components: List[ComponentInput] = []
    operations: List[OperationInput] = []
    overhead_rate: float = 0


class ConsumeLineInput(BaseModel):
    quantity_consumed: float = 0
    unit_cost: float = 0


class WorkOrderTimeInput(BaseModel):
    duration_minutes: float = 0
    cost_per_hour: float = 0


class MoActualCostRequest(BaseModel):
    tenant_id: str
    consume_lines: List[ConsumeLineInput] = []
    work_order_times: List[WorkOrderTimeInput] = []
    overhead_rate: float = 0


def _check_key(key: Optional[str]) -> None:
    secret = os.environ.get("INTERNAL_SERVICE_SECRET")
    if secret and key != secret:
        raise HTTPException(status_code=403, detail="Invalid service key")


@router.post("/manufacturing/bom-cost")
async def bom_cost_rollup(
    req: BomCostRequest,
    x_internal_service_key: Optional[str] = Header(None),
) -> Dict[str, Any]:
    _check_key(x_internal_service_key)
    return ManufacturingService.bom_cost_rollup(
        bom_quantity=req.bom_quantity,
        components=[c.model_dump() for c in req.components],
        operations=[o.model_dump() for o in req.operations],
        overhead_rate=req.overhead_rate,
    )


@router.post("/manufacturing/mo-actual-cost")
async def mo_actual_cost(
    req: MoActualCostRequest,
    x_internal_service_key: Optional[str] = Header(None),
) -> Dict[str, Any]:
    _check_key(x_internal_service_key)
    return ManufacturingService.mo_actual_cost(
        consume_lines=[c.model_dump() for c in req.consume_lines],
        work_order_times=[w.model_dump() for w in req.work_order_times],
        overhead_rate=req.overhead_rate,
    )
