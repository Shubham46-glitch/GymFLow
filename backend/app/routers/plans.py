from fastapi import APIRouter, Depends, status
from pymongo.database import Database
from app.db.mongo import get_database
from app.deps.auth import AuthContext, require_any_permission, require_permission
from app.schemas.common import StaffPermission
from app.schemas.gym_ops import PlanCreateRequest
from app.services.payment_service import GymOpsService

router = APIRouter(prefix="/plans", tags=["Membership Plans"])


@router.get("")
def list_plans(
    auth: AuthContext = Depends(
        require_any_permission(
            StaffPermission.MEMBERSHIPS_VIEW,
            StaffPermission.MEMBERS_VIEW,
            StaffPermission.DASHBOARD_VIEW,
            StaffPermission.PAYMENTS_VIEW,
            StaffPermission.PAYMENTS_CREATE,
        )
    ),
    db: Database = Depends(get_database),
):
    items = GymOpsService(db).list_plans(auth)
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_plan(
    payload: PlanCreateRequest,
    auth: AuthContext = Depends(require_permission(StaffPermission.MEMBERSHIPS_CREATE)),
    db: Database = Depends(get_database),
):
    item = GymOpsService(db).create_plan(auth, payload)
    return {"success": True, "data": item.model_dump()}


@router.patch("/{plan_id}/toggle")
def toggle_plan(
    plan_id: str,
    auth: AuthContext = Depends(require_permission(StaffPermission.MEMBERSHIPS_EDIT)),
    db: Database = Depends(get_database),
):
    item = GymOpsService(db).toggle_plan_active(auth, plan_id)
    return {"success": True, "data": item.model_dump()}
