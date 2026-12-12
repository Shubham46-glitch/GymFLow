from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database
from app.db.mongo import get_database
from app.deps.auth import AuthContext, require_any_permission, require_permission
from app.schemas.common import StaffPermission, UserRole
from app.schemas.gym_ops import (
    MembershipCreateRequest,
    MembershipFreezeRequest,
    MembershipRenewRequest,
)
from app.services.payment_service import GymOpsService

router = APIRouter(prefix="/memberships", tags=["Memberships"])


@router.get("")
def list_memberships(
    memberId: str | None = Query(default=None),
    auth: AuthContext = Depends(
        require_any_permission(
            StaffPermission.MEMBERSHIPS_VIEW,
            StaffPermission.MEMBERS_VIEW,
            StaffPermission.PAYMENTS_VIEW,
            StaffPermission.PAYMENTS_CREATE,
            StaffPermission.DASHBOARD_VIEW,
        )
    ),
    db: Database = Depends(get_database),
):
    items = GymOpsService(db).list_memberships(auth, member_id=memberId)
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.post("", status_code=status.HTTP_201_CREATED)
def assign_membership(
    payload: MembershipCreateRequest,
    auth: AuthContext = Depends(require_permission(StaffPermission.MEMBERSHIPS_CREATE)),
    db: Database = Depends(get_database),
):
    if (
        auth.role != UserRole.OWNER
        and payload.initialAmount > 0
        and StaffPermission.PAYMENTS_CREATE.value not in auth.permissions
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Missing required permission: payments.create"},
        )
    res = GymOpsService(db).assign_membership(auth, payload)
    return {"success": True, "data": res}


@router.post("/{membership_id}/renew", status_code=status.HTTP_201_CREATED)
def renew_membership(
    membership_id: str,
    payload: MembershipRenewRequest,
    auth: AuthContext = Depends(require_permission(StaffPermission.MEMBERSHIPS_EDIT)),
    db: Database = Depends(get_database),
):
    if (
        auth.role != UserRole.OWNER
        and payload.initialAmount > 0
        and StaffPermission.PAYMENTS_CREATE.value not in auth.permissions
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Missing required permission: payments.create"},
        )
    res = GymOpsService(db).renew_membership(auth, membership_id, payload)
    return {"success": True, "data": res}


@router.post("/{membership_id}/freeze")
def freeze_membership(
    membership_id: str,
    payload: MembershipFreezeRequest,
    auth: AuthContext = Depends(require_permission(StaffPermission.MEMBERSHIPS_EDIT)),
    db: Database = Depends(get_database),
):
    item = GymOpsService(db).freeze_membership(auth, membership_id, payload.reason)
    return {"success": True, "data": item.model_dump()}


@router.post("/{membership_id}/unfreeze")
def unfreeze_membership(
    membership_id: str,
    auth: AuthContext = Depends(require_permission(StaffPermission.MEMBERSHIPS_EDIT)),
    db: Database = Depends(get_database),
):
    item = GymOpsService(db).unfreeze_membership(auth, membership_id)
    return {"success": True, "data": item.model_dump()}
