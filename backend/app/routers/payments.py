from typing import Literal
from fastapi import APIRouter, Depends, Query, Response, status
from pymongo.database import Database
from app.db.mongo import get_database
from app.deps.auth import (
    AuthContext,
    require_any_permission,
    require_owner,
    require_permission,
)
from app.schemas.common import StaffPermission
from app.schemas.gym_ops import PaymentCreateRequest, PaymentReversalRequest
from app.services.demo_seed_service import reset_payment_demo_data, seed_payment_demo_data
from app.services.payment_service import GymOpsService

router = APIRouter(prefix="/payments", tags=["Payments"])


@router.get("/stats")
def get_payment_stats(
    rangePreset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"] = Query(default="ALL"),
    startDate: str | None = Query(default=None),
    endDate: str | None = Query(default=None),
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    """Owner-only financial statistics endpoint."""
    stats = GymOpsService(db).get_payment_dashboard_stats(
        auth,
        range_preset=rangePreset,
        start_date=startDate,
        end_date=endDate,
    )
    return {"success": True, "data": stats.model_dump()}


@router.get("/audit-logs")
def get_payment_audit_logs(
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    """Owner-only immutable payment audit trail."""
    logs = GymOpsService(db).list_audit_logs(auth)
    return {"success": True, "data": [log.model_dump() for log in logs]}


@router.post("/demo-seed")
def seed_demo_payments(
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    """Owner-only idempotent seeding of Payment Management DEMO records."""
    result = seed_payment_demo_data(db, gym_id=auth.gym_id)
    return {"success": True, "data": result}


@router.delete("/demo-seed")
def reset_demo_payments(
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    """Owner-only safe deletion of DEMO-only records (isDemo=True)."""
    result = reset_payment_demo_data(db, gym_id=auth.gym_id)
    return {"success": True, "data": result}


@router.get("")
def list_payments(
    search: str | None = Query(default=None),
    method: str | None = Query(default=None),
    statusFilter: str | None = Query(default=None),
    rangePreset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"] = Query(default="ALL"),
    startDate: str | None = Query(default=None),
    endDate: str | None = Query(default=None),
    memberId: str | None = Query(default=None),
    sortOrder: Literal["newest", "oldest"] = Query(default="newest"),
    auth: AuthContext = Depends(
        require_any_permission(StaffPermission.PAYMENTS_VIEW, StaffPermission.PAYMENTS_CREATE)
    ),
    db: Database = Depends(get_database),
):
    items = GymOpsService(db).list_payments(
        auth,
        search=search,
        method=method,
        status_filter=statusFilter,
        range_preset=rangePreset,
        start_date=startDate,
        end_date=endDate,
        member_id=memberId,
        sort_order=sortOrder,
    )
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.post("", status_code=status.HTTP_201_CREATED)
def record_payment(
    payload: PaymentCreateRequest,
    auth: AuthContext = Depends(require_permission(StaffPermission.PAYMENTS_CREATE)),
    db: Database = Depends(get_database),
):
    item = GymOpsService(db).record_payment(auth, payload)
    return {"success": True, "data": item.model_dump()}


@router.get("/{payment_id}/receipt")
def download_payment_receipt(
    payment_id: str,
    auth: AuthContext = Depends(
        require_any_permission(StaffPermission.PAYMENTS_VIEW, StaffPermission.PAYMENTS_CREATE)
    ),
    db: Database = Depends(get_database),
):
    pdf_bytes, filename = GymOpsService(db).get_receipt_pdf(auth, payment_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{payment_id}")
def get_payment_detail(
    payment_id: str,
    auth: AuthContext = Depends(
        require_any_permission(StaffPermission.PAYMENTS_VIEW, StaffPermission.PAYMENTS_CREATE)
    ),
    db: Database = Depends(get_database),
):
    item = GymOpsService(db).get_payment_detail(auth, payment_id)
    return {"success": True, "data": item.model_dump()}


@router.post("/{payment_id}/reverse")
def reverse_payment(
    payment_id: str,
    payload: PaymentReversalRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    """Owner-only payment reversal creating an immutable REVERSAL entry and audit log."""
    item = GymOpsService(db).reverse_payment(auth, payment_id, payload)
    return {"success": True, "data": item.model_dump()}
