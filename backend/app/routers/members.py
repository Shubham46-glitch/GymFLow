from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.database import Database
from app.db.mongo import get_database
from app.deps.auth import AuthContext, require_any_permission, require_permission
from app.schemas.common import StaffPermission, UserRole
from app.schemas.gym_ops import MemberCreateRequest, MemberUpdateRequest
from app.services.payment_service import GymOpsService

router = APIRouter(prefix="/members", tags=["Members"])


@router.get("")
def list_members(
    auth: AuthContext = Depends(
        require_any_permission(
            StaffPermission.MEMBERS_VIEW,
            StaffPermission.MEMBERSHIPS_VIEW,
            StaffPermission.PAYMENTS_VIEW,
            StaffPermission.PAYMENTS_CREATE,
            StaffPermission.DASHBOARD_VIEW,
        )
    ),
    db: Database = Depends(get_database),
):
    items = GymOpsService(db).list_members(auth)
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_member(
    payload: MemberCreateRequest,
    auth: AuthContext = Depends(require_permission(StaffPermission.MEMBERS_CREATE)),
    db: Database = Depends(get_database),
):
    if auth.role != UserRole.OWNER:
        if payload.planId and StaffPermission.MEMBERSHIPS_CREATE.value not in auth.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Missing required permission: memberships.create"},
            )
        if payload.initialPaymentAmount > 0 and StaffPermission.PAYMENTS_CREATE.value not in auth.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Missing required permission: payments.create"},
            )
    result = GymOpsService(db).create_member(auth, payload)
    return {"success": True, "data": result}


@router.patch("/{member_id}")
def update_member(
    member_id: str,
    payload: MemberUpdateRequest,
    auth: AuthContext = Depends(
        require_any_permission(StaffPermission.MEMBERS_EDIT, StaffPermission.MEMBERS_DELETE)
    ),
    db: Database = Depends(get_database),
):
    if auth.role != UserRole.OWNER:
        if payload.status is not None and StaffPermission.MEMBERS_DELETE.value not in auth.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Missing required permission: members.delete"},
            )
        if payload.profilePhotoUrl is not None and StaffPermission.MEMBERS_EDIT.value not in auth.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Missing required permission: members.edit"},
            )
    item = GymOpsService(db).update_member(auth, member_id, payload)
    return {"success": True, "data": item.model_dump()}


@router.get("/{member_id}/payment-history")
def get_member_payment_history(
    member_id: str,
    auth: AuthContext = Depends(
        require_any_permission(
            StaffPermission.PAYMENTS_VIEW,
            StaffPermission.PAYMENTS_CREATE,
            StaffPermission.MEMBERS_VIEW,
        )
    ),
    db: Database = Depends(get_database),
):
    summary = GymOpsService(db).get_member_payment_summary(auth, member_id)
    return {"success": True, "data": summary.model_dump()}
