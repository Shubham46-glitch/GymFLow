from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional
from bson import ObjectId
from fastapi import HTTPException, status
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.deps.auth import AuthContext
from app.repositories.auth_repository import AuthRepository
from app.repositories.gym_ops_repository import (
    GymOpsRepository,
    add_days_iso,
    add_duration_iso,
    derive_payment_status,
    today_utc_iso,
)
from app.schemas.common import (
    DurationUnit,
    MembershipStatus,
    PaymentDirection,
    PaymentEntryType,
    PaymentMethod,
    PaymentStatus,
    PlanType,
    UserRole,
)
from app.schemas.gym_ops import (
    AuditLogResponse,
    EmergencyContactSchema,
    MemberCreateRequest,
    MemberPaymentSummaryResponse,
    MemberResponse,
    MemberUpdateRequest,
    MembershipCreateRequest,
    MembershipRenewRequest,
    MembershipResponse,
    PaymentCreateRequest,
    PaymentDashboardStatsResponse,
    PaymentReversalRequest,
    PaymentResponse,
    PlanCreateRequest,
    PlanResponse,
)
from app.services.activity_logger import log_staff_activity
from app.services.receipt_service import generate_payment_receipt_pdf


def _iso(dt: Any) -> str:
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return str(dt or "")


def _serialize_plan(doc: Dict[str, Any]) -> PlanResponse:
    return PlanResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        name=doc["name"],
        planType=PlanType(doc["planType"]),
        tierLabel=doc.get("tierLabel"),
        durationValue=int(doc["durationValue"]),
        durationUnit=DurationUnit(doc["durationUnit"]),
        price=int(doc["price"]),
        description=doc.get("description"),
        benefits=list(doc.get("benefits", [])),
        coverImageUrl=doc.get("coverImageUrl"),
        isActive=bool(doc.get("isActive", True)),
    )


def _serialize_member(doc: Dict[str, Any]) -> MemberResponse:
    ec = doc.get("emergencyContact")
    return MemberResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        memberCode=doc["memberCode"],
        fullName=doc["fullName"],
        phone=doc["phone"],
        email=doc.get("email"),
        age=doc.get("age"),
        dateOfBirth=doc.get("dateOfBirth"),
        address=doc.get("address"),
        emergencyContact=EmergencyContactSchema(**ec) if ec else None,
        joiningDate=doc["joiningDate"],
        status=doc.get("status", "ACTIVE"),
        profilePhotoUrl=doc.get("profilePhotoUrl"),
        notes=doc.get("notes"),
        isDemo=bool(doc.get("isDemo", False)),
        demoTag=doc.get("demoTag"),
        createdAt=_iso(doc.get("createdAt")),
    )


def _serialize_membership(doc: Dict[str, Any]) -> MembershipResponse:
    total_fee = int(doc["totalFee"])
    amount_paid = int(doc["amountPaid"])
    remaining = max(0, total_fee - amount_paid)
    due_date = doc.get("paymentDueDate") or doc["startDate"]
    derived_status = derive_payment_status(total_fee, amount_paid, due_date)
    return MembershipResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        memberId=str(doc["memberId"]),
        planId=str(doc["planId"]),
        planName=doc["planName"],
        planType=PlanType(doc["planType"]),
        startDate=doc["startDate"],
        originalEndDate=doc["originalEndDate"],
        endDate=doc["endDate"],
        paymentDueDate=due_date,
        status=MembershipStatus(doc["status"]),
        totalFrozenDays=int(doc.get("totalFrozenDays", 0)),
        frozenAt=doc.get("frozenAt"),
        freezeReason=doc.get("freezeReason"),
        renewedFromMembershipId=(
            str(doc["renewedFromMembershipId"]) if doc.get("renewedFromMembershipId") else None
        ),
        totalFee=total_fee,
        amountPaid=amount_paid,
        remainingBalance=remaining,
        paymentStatus=derived_status,
        isDemo=bool(doc.get("isDemo", False)),
        demoTag=doc.get("demoTag"),
    )


def _serialize_payment(doc: Dict[str, Any]) -> PaymentResponse:
    return PaymentResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        transactionId=doc["transactionId"],
        receiptNumber=doc["receiptNumber"],
        memberId=str(doc["memberId"]),
        memberName=doc["memberName"],
        memberCode=doc["memberCode"],
        membershipId=str(doc["membershipId"]),
        planName=doc["planName"],
        entryType=PaymentEntryType(doc["entryType"]),
        direction=PaymentDirection(doc["direction"]),
        amount=int(doc["amount"]),
        previouslyPaid=int(doc["previouslyPaid"]),
        remainingBalanceAfter=int(doc["remainingBalanceAfter"]),
        totalFee=int(doc["totalFee"]),
        method=PaymentMethod(doc["method"]),
        paymentDate=doc["paymentDate"],
        referenceId=doc.get("referenceId"),
        notes=doc.get("notes"),
        relatedPaymentId=str(doc["relatedPaymentId"]) if doc.get("relatedPaymentId") else None,
        isReversed=bool(doc.get("isReversed", False)),
        reversalReason=doc.get("reversalReason"),
        recordedByUserId=str(doc["recordedByUserId"]),
        recordedByName=doc["recordedByName"],
        recordedByRole=doc["recordedByRole"],
        membershipPaymentStatusAfter=PaymentStatus(doc["membershipPaymentStatusAfter"]),
        isDemo=bool(doc.get("isDemo", False)),
        demoTag=doc.get("demoTag"),
        createdAt=_iso(doc.get("createdAt")),
    )


def _serialize_audit(doc: Dict[str, Any]) -> AuditLogResponse:
    return AuditLogResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        action=doc["action"],
        entityType=doc["entityType"],
        entityId=str(doc["entityId"]),
        actorUserId=str(doc["actorUserId"]),
        actorName=doc["actorName"],
        actorRole=doc["actorRole"],
        reason=doc.get("reason"),
        details=dict(doc.get("details", {})),
        createdAt=_iso(doc.get("createdAt")),
    )


class GymOpsService:
    """Business logic for GymFlow plans, members, memberships, immutable payments, and receipts."""

    def __init__(self, db: Database) -> None:
        self.db = db
        self.repo = GymOpsRepository(db)
        self.auth_repo = AuthRepository(db)

    def _actor_meta(self, auth: AuthContext) -> tuple[ObjectId, str, str]:
        user_doc = self.auth_repo.find_user_by_id(auth.user_id)
        actor_name = user_doc["name"] if user_doc else "User"
        return ObjectId(auth.user_id), actor_name, auth.role.value

    # ---- Plans ----
    def list_plans(self, auth: AuthContext) -> List[PlanResponse]:
        docs = self.repo.list_plans(ObjectId(auth.gym_id))
        return [_serialize_plan(d) for d in docs]

    def create_plan(self, auth: AuthContext, payload: PlanCreateRequest) -> PlanResponse:
        gym_oid = ObjectId(auth.gym_id)
        try:
            doc = self.repo.create_plan(
                gym_oid,
                {
                    "name": payload.name.strip(),
                    "planType": payload.planType.value,
                    "tierLabel": payload.tierLabel.strip() if payload.tierLabel else None,
                    "durationValue": payload.durationValue,
                    "durationUnit": payload.durationUnit.value,
                    "price": payload.price,
                    "description": payload.description.strip() if payload.description else None,
                    "benefits": [b.strip() for b in payload.benefits if b.strip()],
                    "coverImageUrl": payload.coverImageUrl,
                },
            )
        except DuplicateKeyError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "PLAN_EXISTS", "message": "A plan with this name already exists."},
            )
        return _serialize_plan(doc)

    def toggle_plan_active(self, auth: AuthContext, plan_id: str) -> PlanResponse:
        doc = self.repo.toggle_plan_active(ObjectId(auth.gym_id), plan_id)
        if doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Plan not found."})
        return _serialize_plan(doc)

    # ---- Members ----
    def list_members(self, auth: AuthContext) -> List[MemberResponse]:
        docs = self.repo.list_members(ObjectId(auth.gym_id))
        return [_serialize_member(d) for d in docs]

    def create_member(
        self, auth: AuthContext, payload: MemberCreateRequest
    ) -> Dict[str, Any]:
        gym_oid = ObjectId(auth.gym_id)
        self.repo.ensure_default_plans(gym_oid)

        plan_doc: Optional[Dict[str, Any]] = None
        if payload.planId:
            plan_doc = self.repo.find_plan(gym_oid, payload.planId)
            if plan_doc is None or not plan_doc.get("isActive", True):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"code": "INVALID_PLAN", "message": "Selected membership plan is invalid or inactive."},
                )
            if payload.initialPaymentAmount > int(plan_doc["price"]):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"code": "EXCEEDS_BALANCE", "message": "Initial payment cannot exceed plan fee."},
                )

        try:
            member_doc = self.repo.create_member(
                gym_oid,
                {
                    "fullName": payload.fullName.strip(),
                    "phone": payload.phone.strip(),
                    "email": payload.email,
                    "age": payload.age,
                    "dateOfBirth": payload.dateOfBirth,
                    "address": payload.address.strip() if payload.address else None,
                    "emergencyContact": payload.emergencyContact.model_dump() if payload.emergencyContact else None,
                    "joiningDate": payload.joiningDate,
                    "profilePhotoUrl": payload.profilePhotoUrl,
                    "notes": payload.notes.strip() if payload.notes else None,
                    "createdBy": ObjectId(auth.user_id),
                },
            )
        except DuplicateKeyError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "PHONE_EXISTS", "message": "A member with this phone number already exists."},
            )

        actor_oid, actor_name, actor_role = self._actor_meta(auth)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type="MEMBER_ADDED",
            description=f"Registered member {member_doc['fullName']} ({member_doc['memberCode']}).",
            entity_type="MEMBER",
            entity_id=str(member_doc["_id"]),
        )

        membership_resp: Optional[MembershipResponse] = None
        payment_resp: Optional[PaymentResponse] = None
        if plan_doc is not None:
            ms_doc, pay_doc = self._create_membership_internal(
                auth=auth,
                gym_oid=gym_oid,
                member_doc=member_doc,
                plan_doc=plan_doc,
                start_date=payload.joiningDate,
                payment_due_date=payload.paymentDueDate or add_days_iso(payload.joiningDate, 7),
                total_fee=int(plan_doc["price"]),
                initial_amount=payload.initialPaymentAmount,
                method=payload.paymentMethod,
                reference_id=payload.referenceId,
                notes="Initial enrollment payment",
                renewed_from_id=None,
            )
            membership_resp = _serialize_membership(ms_doc)
            if pay_doc is not None:
                payment_resp = _serialize_payment(pay_doc)

        return {
            "member": _serialize_member(member_doc).model_dump(),
            "membership": membership_resp.model_dump() if membership_resp else None,
            "payment": payment_resp.model_dump() if payment_resp else None,
        }

    def update_member(
        self, auth: AuthContext, member_id: str, payload: MemberUpdateRequest
    ) -> MemberResponse:
        updates: Dict[str, Any] = {}
        if payload.status is not None:
            updates["status"] = payload.status
        if payload.profilePhotoUrl is not None:
            updates["profilePhotoUrl"] = payload.profilePhotoUrl
        if not updates:
            doc = self.repo.find_member(ObjectId(auth.gym_id), member_id)
        else:
            doc = self.repo.update_member(ObjectId(auth.gym_id), member_id, updates)
        if doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Member not found."})
        if updates:
            _, actor_name, actor_role = self._actor_meta(auth)
            log_staff_activity(
                self.db,
                gym_id=ObjectId(auth.gym_id),
                actor_user_id=auth.user_id,
                actor_name=actor_name,
                actor_role=actor_role,
                action_type="MEMBER_UPDATED",
                description=f"Updated member profile {doc['fullName']} ({doc['memberCode']}).",
                entity_type="MEMBER",
                entity_id=str(doc["_id"]),
            )
        return _serialize_member(doc)

    # ---- Memberships ----
    def _create_membership_internal(
        self,
        *,
        auth: AuthContext,
        gym_oid: ObjectId,
        member_doc: Dict[str, Any],
        plan_doc: Dict[str, Any],
        start_date: str,
        payment_due_date: str,
        total_fee: int,
        initial_amount: int,
        method: PaymentMethod,
        reference_id: Optional[str],
        notes: Optional[str],
        renewed_from_id: Optional[ObjectId],
    ) -> tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
        if initial_amount < 0 or initial_amount > total_fee:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_AMOUNT", "message": "Initial payment must be between 0 and total fee."},
            )
        end_date = add_duration_iso(
            start_date, int(plan_doc["durationValue"]), DurationUnit(plan_doc["durationUnit"])
        )
        initial_status = derive_payment_status(total_fee, 0, payment_due_date)
        ms_doc = self.repo.create_membership(
            gym_oid,
            {
                "memberId": member_doc["_id"],
                "planId": plan_doc["_id"],
                "planName": plan_doc["name"],
                "planType": plan_doc["planType"],
                "startDate": start_date,
                "originalEndDate": end_date,
                "endDate": end_date,
                "paymentDueDate": payment_due_date,
                "status": MembershipStatus.ACTIVE.value,
                "totalFrozenDays": 0,
                "renewedFromMembershipId": renewed_from_id,
                "totalFee": total_fee,
                "amountPaid": 0,
                "remainingBalance": total_fee,
                "storedPaymentStatus": initial_status.value,
                "createdBy": ObjectId(auth.user_id),
            },
        )
        pay_doc: Optional[Dict[str, Any]] = None
        if initial_amount > 0:
            pay_doc = self._record_payment_core(
                auth=auth,
                gym_oid=gym_oid,
                member_doc=member_doc,
                ms_doc=ms_doc,
                amount=initial_amount,
                method=method,
                payment_date=today_utc_iso(),
                reference_id=reference_id,
                notes=notes,
                idempotency_key=None,
            )
            refreshed = self.repo.find_membership(gym_oid, str(ms_doc["_id"]))
            if refreshed is not None:
                ms_doc = refreshed
        return ms_doc, pay_doc

    def list_memberships(self, auth: AuthContext, member_id: str | None = None) -> List[MembershipResponse]:
        docs = self.repo.list_memberships(ObjectId(auth.gym_id), member_id=member_id)
        return [_serialize_membership(d) for d in docs]

    def assign_membership(
        self, auth: AuthContext, payload: MembershipCreateRequest
    ) -> Dict[str, Any]:
        gym_oid = ObjectId(auth.gym_id)
        member_doc = self.repo.find_member(gym_oid, payload.memberId)
        if member_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Member not found."})
        if member_doc.get("status") != "ACTIVE":
            raise HTTPException(
                status_code=400,
                detail={"code": "MEMBER_INACTIVE", "message": "Cannot assign membership to an inactive member."},
            )
        plan_doc = self.repo.find_plan(gym_oid, payload.planId)
        if plan_doc is None or not plan_doc.get("isActive", True):
            raise HTTPException(
                status_code=400,
                detail={"code": "INVALID_PLAN", "message": "Selected plan is invalid or inactive."},
            )
        total_fee = payload.totalFee if payload.totalFee is not None else int(plan_doc["price"])
        due_date = payload.paymentDueDate or add_days_iso(payload.startDate, 7)
        ms_doc, pay_doc = self._create_membership_internal(
            auth=auth,
            gym_oid=gym_oid,
            member_doc=member_doc,
            plan_doc=plan_doc,
            start_date=payload.startDate,
            payment_due_date=due_date,
            total_fee=total_fee,
            initial_amount=payload.initialAmount,
            method=payload.method,
            reference_id=payload.referenceId,
            notes=payload.notes or "Initial payment at membership creation",
            renewed_from_id=None,
        )
        _, actor_name, actor_role = self._actor_meta(auth)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type="MEMBERSHIP_ASSIGNED",
            description=f"Assigned {plan_doc['name']} membership to {member_doc['fullName']} ({member_doc['memberCode']}).",
            entity_type="MEMBERSHIP",
            entity_id=str(ms_doc["_id"]),
        )
        return {
            "membership": _serialize_membership(ms_doc).model_dump(),
            "payment": _serialize_payment(pay_doc).model_dump() if pay_doc else None,
        }

    def renew_membership(
        self, auth: AuthContext, prev_membership_id: str, payload: MembershipRenewRequest
    ) -> Dict[str, Any]:
        gym_oid = ObjectId(auth.gym_id)
        prev_ms = self.repo.find_membership(gym_oid, prev_membership_id)
        if prev_ms is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Membership not found."})
        if prev_ms["status"] == MembershipStatus.FROZEN.value:
            raise HTTPException(
                status_code=400,
                detail={"code": "MEMBERSHIP_FROZEN", "message": "Unfreeze the current membership before renewing."},
            )
        member_doc = self.repo.find_member(gym_oid, str(prev_ms["memberId"]))
        if member_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Member not found."})
        plan_doc = self.repo.find_plan(gym_oid, payload.planId)
        if plan_doc is None or not plan_doc.get("isActive", True):
            raise HTTPException(status_code=400, detail={"code": "INVALID_PLAN", "message": "Selected plan is invalid."})

        today_iso = today_utc_iso()
        resolved_start = payload.startDate or (
            add_days_iso(prev_ms["endDate"], 1)
            if prev_ms["status"] == MembershipStatus.ACTIVE.value
            else today_iso
        )
        due_date = payload.paymentDueDate or add_days_iso(resolved_start, 7)
        ms_doc, pay_doc = self._create_membership_internal(
            auth=auth,
            gym_oid=gym_oid,
            member_doc=member_doc,
            plan_doc=plan_doc,
            start_date=resolved_start,
            payment_due_date=due_date,
            total_fee=int(plan_doc["price"]),
            initial_amount=payload.initialAmount,
            method=payload.method,
            reference_id=payload.referenceId,
            notes="Renewal payment",
            renewed_from_id=prev_ms["_id"],
        )
        _, actor_name, actor_role = self._actor_meta(auth)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type="MEMBERSHIP_RENEWED",
            description=f"Renewed {plan_doc['name']} membership for {member_doc['fullName']} ({member_doc['memberCode']}).",
            entity_type="MEMBERSHIP",
            entity_id=str(ms_doc["_id"]),
        )
        return {
            "membership": _serialize_membership(ms_doc).model_dump(),
            "payment": _serialize_payment(pay_doc).model_dump() if pay_doc else None,
        }

    def freeze_membership(self, auth: AuthContext, membership_id: str, reason: str) -> MembershipResponse:
        gym_oid = ObjectId(auth.gym_id)
        ms_doc = self.repo.find_membership(gym_oid, membership_id)
        if ms_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Membership not found."})
        if ms_doc["status"] != MembershipStatus.ACTIVE.value:
            raise HTTPException(status_code=400, detail={"code": "INVALID_STATE", "message": "Only active memberships can be frozen."})
        updated = self.repo.update_membership(
            gym_oid,
            ms_doc["_id"],
            {
                "status": MembershipStatus.FROZEN.value,
                "frozenAt": today_utc_iso(),
                "freezeReason": reason.strip(),
            },
        )
        assert updated is not None
        return _serialize_membership(updated)

    def unfreeze_membership(self, auth: AuthContext, membership_id: str) -> MembershipResponse:
        gym_oid = ObjectId(auth.gym_id)
        ms_doc = self.repo.find_membership(gym_oid, membership_id)
        if ms_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Membership not found."})
        if ms_doc["status"] != MembershipStatus.FROZEN.value:
            raise HTTPException(status_code=400, detail={"code": "INVALID_STATE", "message": "Membership is not frozen."})

        today_iso = today_utc_iso()
        frozen_date = datetime.strptime(ms_doc.get("frozenAt") or today_iso, "%Y-%m-%d").date()
        today_date = datetime.strptime(today_iso, "%Y-%m-%d").date()
        elapsed = max(0, (today_date - frozen_date).days)
        extended_end = add_days_iso(ms_doc["endDate"], elapsed)
        next_status = (
            MembershipStatus.EXPIRED.value if extended_end < today_iso else MembershipStatus.ACTIVE.value
        )
        updated = self.repo.update_membership(
            gym_oid,
            ms_doc["_id"],
            {
                "status": next_status,
                "endDate": extended_end,
                "totalFrozenDays": int(ms_doc.get("totalFrozenDays", 0)) + elapsed,
                "frozenAt": None,
                "freezeReason": None,
            },
        )
        assert updated is not None
        return _serialize_membership(updated)

    # ---- Payments ----
    def _record_payment_core(
        self,
        *,
        auth: AuthContext,
        gym_oid: ObjectId,
        member_doc: Dict[str, Any],
        ms_doc: Dict[str, Any],
        amount: int,
        method: PaymentMethod,
        payment_date: str,
        reference_id: Optional[str],
        notes: Optional[str],
        idempotency_key: Optional[str],
        is_demo: bool = False,
        demo_tag: Optional[str] = None,
    ) -> Dict[str, Any]:
        if idempotency_key:
            existing = self.repo.find_payment_by_idempotency_key(gym_oid, idempotency_key)
            if existing is not None:
                return existing

        before_ms = self.repo.atomic_apply_payment_to_membership(
            gym_id=gym_oid,
            membership_id=ms_doc["_id"],
            amount=amount,
        )
        if before_ms is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "EXCEEDS_REMAINING_BALANCE",
                    "message": "Payment amount exceeds remaining balance or membership is cancelled.",
                },
            )

        total_fee = int(before_ms["totalFee"])
        prev_paid = int(before_ms["amountPaid"])
        new_paid = prev_paid + amount
        remaining_after = max(0, total_fee - new_paid)
        status_after = derive_payment_status(total_fee, new_paid, before_ms.get("paymentDueDate"))

        actor_oid, actor_name, actor_role = self._actor_meta(auth)
        txn_id, rcp_id = self.repo.generate_unique_txn_and_receipt(gym_oid)
        now = datetime.now(timezone.utc)
        pay_oid = ObjectId()

        payment_doc: Dict[str, Any] = {
            "_id": pay_oid,
            "gymId": gym_oid,
            "transactionId": txn_id,
            "receiptNumber": rcp_id,
            "memberId": member_doc["_id"],
            "memberName": member_doc["fullName"],
            "memberCode": member_doc["memberCode"],
            "membershipId": ms_doc["_id"],
            "planName": ms_doc["planName"],
            "entryType": PaymentEntryType.PAYMENT.value,
            "direction": PaymentDirection.INFLOW.value,
            "amount": amount,
            "previouslyPaid": prev_paid,
            "remainingBalanceAfter": remaining_after,
            "totalFee": total_fee,
            "method": method.value,
            "paymentDate": payment_date,
            "referenceId": reference_id.strip() if reference_id and reference_id.strip() else None,
            "notes": notes.strip() if notes and notes.strip() else None,
            "idempotencyKey": idempotency_key,
            "relatedPaymentId": None,
            "isReversed": False,
            "reversalReason": None,
            "recordedByUserId": actor_oid,
            "recordedByName": actor_name,
            "recordedByRole": actor_role,
            "membershipPaymentStatusAfter": status_after.value,
            "isDemo": is_demo,
            "demoTag": demo_tag,
            "createdAt": now,
            "updatedAt": now,
        }
        audit_doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_oid,
            "action": "PAYMENT_RECORDED",
            "entityType": "PAYMENT",
            "entityId": pay_oid,
            "actorUserId": actor_oid,
            "actorName": actor_name,
            "actorRole": actor_role,
            "reason": None,
            "isDemo": is_demo,
            "demoTag": demo_tag,
            "details": {
                "transactionId": txn_id,
                "receiptNumber": rcp_id,
                "memberId": str(member_doc["_id"]),
                "membershipId": str(ms_doc["_id"]),
                "amount": amount,
                "method": method.value,
                "remainingBalanceAfter": remaining_after,
                "statusAfter": status_after.value,
            },
            "createdAt": now,
        }
        try:
            self.repo.insert_payment_and_audit(payment_doc=payment_doc, audit_doc=audit_doc)
        except DuplicateKeyError:
            if idempotency_key:
                existing = self.repo.find_payment_by_idempotency_key(gym_oid, idempotency_key)
                if existing is not None:
                    return existing
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "DUPLICATE_TRANSACTION", "message": "Duplicate transaction submission detected."},
            )
        if not is_demo:
            log_staff_activity(
                self.db,
                gym_id=gym_oid,
                actor_user_id=auth.user_id,
                actor_name=actor_name,
                actor_role=actor_role,
                action_type="PAYMENT_RECORDED",
                description=f"Recorded {method.value} payment {txn_id} of ₹{amount / 100:,.0f} for {member_doc['fullName']}.",
                entity_type="PAYMENT",
                entity_id=str(pay_oid),
            )
        return payment_doc

    def record_payment(self, auth: AuthContext, payload: PaymentCreateRequest) -> PaymentResponse:
        gym_oid = ObjectId(auth.gym_id)
        if payload.idempotencyKey:
            existing = self.repo.find_payment_by_idempotency_key(gym_oid, payload.idempotencyKey)
            if existing is not None:
                return _serialize_payment(existing)

        member_doc = self.repo.find_member(gym_oid, payload.memberId)
        if member_doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MEMBER_NOT_FOUND", "message": "Selected member was not found."},
            )
        if member_doc.get("status") != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "MEMBER_INACTIVE", "message": "Cannot record payment for an inactive member."},
            )

        ms_doc = self.repo.find_membership(gym_oid, payload.membershipId)
        if ms_doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MEMBERSHIP_NOT_FOUND", "message": "Selected membership was not found."},
            )
        if ms_doc["memberId"] != member_doc["_id"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "MEMBERSHIP_MISMATCH", "message": "Membership does not belong to the selected member."},
            )
        if ms_doc["status"] == MembershipStatus.CANCELLED.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "MEMBERSHIP_CANCELLED", "message": "Cannot record payment for a cancelled membership."},
            )
        remaining = max(0, int(ms_doc["totalFee"]) - int(ms_doc["amountPaid"]))
        if payload.amount <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_AMOUNT", "message": "Payment amount must be greater than zero."},
            )
        if payload.amount > remaining:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "EXCEEDS_REMAINING_BALANCE",
                    "message": "Payment amount cannot exceed remaining balance.",
                },
            )

        pay_doc = self._record_payment_core(
            auth=auth,
            gym_oid=gym_oid,
            member_doc=member_doc,
            ms_doc=ms_doc,
            amount=payload.amount,
            method=payload.method,
            payment_date=payload.paymentDate,
            reference_id=payload.referenceId,
            notes=payload.notes,
            idempotency_key=payload.idempotencyKey,
        )
        return _serialize_payment(pay_doc)

    def reverse_payment(
        self, auth: AuthContext, payment_id: str, payload: PaymentReversalRequest
    ) -> PaymentResponse:
        if auth.role != UserRole.OWNER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Only Gym Owners can authorize payment reversals."},
            )
        gym_oid = ObjectId(auth.gym_id)
        target = self.repo.find_payment(gym_oid, payment_id)
        if target is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Transaction not found."})
        if target.get("entryType") != PaymentEntryType.PAYMENT.value:
            raise HTTPException(
                status_code=400,
                detail={"code": "INVALID_ENTRY_TYPE", "message": "Only original payment entries can be reversed."},
            )
        if target.get("isReversed"):
            raise HTTPException(
                status_code=409,
                detail={"code": "ALREADY_REVERSED", "message": "This transaction has already been reversed."},
            )

        reason_clean = payload.reason.strip()
        original = self.repo.atomic_mark_payment_reversed_and_restore_balance(
            gym_id=gym_oid,
            payment_oid=target["_id"],
            reason=reason_clean,
        )
        if original is None:
            raise HTTPException(
                status_code=409,
                detail={"code": "ALREADY_REVERSED", "message": "This transaction has already been reversed."},
            )

        ms_after = self.repo.find_membership(gym_oid, str(original["membershipId"]))
        total_fee = int(ms_after["totalFee"]) if ms_after else int(original["totalFee"])
        paid_after = int(ms_after["amountPaid"]) if ms_after else 0
        rem_after = max(0, total_fee - paid_after)
        due_date = ms_after.get("paymentDueDate") if ms_after else None
        status_after = derive_payment_status(total_fee, paid_after, due_date)

        actor_oid, actor_name, actor_role = self._actor_meta(auth)
        txn_id, rcp_id = self.repo.generate_unique_txn_and_receipt(gym_oid)
        now = datetime.now(timezone.utc)
        rev_oid = ObjectId()
        amt = int(original["amount"])

        rev_doc: Dict[str, Any] = {
            "_id": rev_oid,
            "gymId": gym_oid,
            "transactionId": txn_id,
            "receiptNumber": rcp_id,
            "memberId": original["memberId"],
            "memberName": original["memberName"],
            "memberCode": original["memberCode"],
            "membershipId": original["membershipId"],
            "planName": original["planName"],
            "entryType": PaymentEntryType.REVERSAL.value,
            "direction": PaymentDirection.OUTFLOW.value,
            "amount": amt,
            "previouslyPaid": paid_after + amt,
            "remainingBalanceAfter": rem_after,
            "totalFee": total_fee,
            "method": original["method"],
            "paymentDate": today_utc_iso(),
            "referenceId": original.get("transactionId"),
            "notes": f"Reversal for {original['transactionId']}: {reason_clean}",
            "idempotencyKey": None,
            "relatedPaymentId": original["_id"],
            "isReversed": False,
            "reversalReason": reason_clean,
            "recordedByUserId": actor_oid,
            "recordedByName": actor_name,
            "recordedByRole": actor_role,
            "membershipPaymentStatusAfter": status_after.value,
            "createdAt": now,
            "updatedAt": now,
        }
        audit_doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_oid,
            "action": "PAYMENT_REVERSED",
            "entityType": "PAYMENT",
            "entityId": original["_id"],
            "actorUserId": actor_oid,
            "actorName": actor_name,
            "actorRole": actor_role,
            "reason": reason_clean,
            "details": {
                "reversedTransactionId": original["transactionId"],
                "reversalTransactionId": txn_id,
                "amount": amt,
                "remainingBalanceAfter": rem_after,
                "statusAfter": status_after.value,
            },
            "createdAt": now,
        }
        self.repo.insert_payment_and_audit(payment_doc=rev_doc, audit_doc=audit_doc)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type="PAYMENT_REVERSED",
            description=f"Reversed payment {original['transactionId']} (₹{amt / 100:,.0f}): {reason_clean}.",
            entity_type="PAYMENT",
            entity_id=str(rev_doc["_id"]),
        )
        return _serialize_payment(rev_doc)

    @staticmethod
    def _resolve_date_bounds(
        range_preset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"],
        start_date: Optional[str],
        end_date: Optional[str],
    ) -> tuple[Optional[str], Optional[str]]:
        today = datetime.now(timezone.utc).date()
        if range_preset == "TODAY":
            iso = today.isoformat()
            return iso, iso
        if range_preset == "WEEK":
            week_start = today - timedelta(days=today.weekday())
            return week_start.isoformat(), today.isoformat()
        if range_preset == "MONTH":
            month_start = today.replace(day=1)
            return month_start.isoformat(), today.isoformat()
        if range_preset == "CUSTOM":
            return start_date, end_date
        return None, None

    def list_payments(
        self,
        auth: AuthContext,
        *,
        search: Optional[str] = None,
        method: Optional[str] = None,
        status_filter: Optional[str] = None,
        range_preset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"] = "ALL",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        member_id: Optional[str] = None,
        sort_order: Literal["newest", "oldest"] = "newest",
    ) -> List[PaymentResponse]:
        gym_oid = ObjectId(auth.gym_id)
        docs = self.repo.list_payments(
            gym_oid,
            member_id=member_id,
            sort_asc=(sort_order == "oldest"),
        )
        ms_map = {str(m["_id"]): _serialize_membership(m) for m in self.repo.list_memberships(gym_oid)}
        bound_start, bound_end = self._resolve_date_bounds(range_preset, start_date, end_date)
        q = (search or "").strip().lower()

        results: List[PaymentResponse] = []
        for doc in docs:
            p_date = doc.get("paymentDate", "")
            if bound_start and p_date < bound_start:
                continue
            if bound_end and p_date > bound_end:
                continue
            if method and method != "ALL" and doc.get("method") != method:
                continue

            ms = ms_map.get(str(doc["membershipId"]))
            live_status = ms.paymentStatus.value if ms else doc.get("membershipPaymentStatusAfter")
            if status_filter and status_filter != "ALL":
                if status_filter == "REVERSED":
                    if not doc.get("isReversed") and doc.get("entryType") != "REVERSAL":
                        continue
                elif live_status != status_filter and doc.get("membershipPaymentStatusAfter") != status_filter:
                    continue

            if q:
                haystack = " ".join(
                    [
                        doc.get("transactionId", ""),
                        doc.get("receiptNumber", ""),
                        doc.get("memberName", ""),
                        doc.get("memberCode", ""),
                        doc.get("referenceId") or "",
                        doc.get("planName", ""),
                    ]
                ).lower()
                if q not in haystack:
                    continue
            results.append(_serialize_payment(doc))
        return results

    def get_payment_detail(self, auth: AuthContext, payment_id: str) -> PaymentResponse:
        doc = self.repo.find_payment(ObjectId(auth.gym_id), payment_id)
        if doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Transaction not found."})
        return _serialize_payment(doc)

    def get_payment_dashboard_stats(
        self,
        auth: AuthContext,
        *,
        range_preset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"] = "ALL",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> PaymentDashboardStatsResponse:
        if auth.role != UserRole.OWNER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Financial statistics are restricted to Gym Owners."},
            )
        gym_oid = ObjectId(auth.gym_id)
        bound_start, bound_end = self._resolve_date_bounds(range_preset, start_date, end_date)

        all_payments = self.repo.list_payments(gym_oid, sort_asc=False)
        filtered_payments: List[Dict[str, Any]] = []
        for p in all_payments:
            p_date = p.get("paymentDate", "")
            if bound_start and p_date < bound_start:
                continue
            if bound_end and p_date > bound_end:
                continue
            filtered_payments.append(p)

        gross_inflow = sum(
            int(p["amount"]) for p in filtered_payments if p.get("direction") == PaymentDirection.INFLOW.value
        )
        total_reversed = sum(
            int(p["amount"]) for p in filtered_payments if p.get("direction") == PaymentDirection.OUTFLOW.value
        )
        total_collected = gross_inflow - total_reversed

        method_breakdown: Dict[str, int] = {m.value: 0 for m in PaymentMethod}
        for p in filtered_payments:
            m_key = p.get("method", PaymentMethod.OTHER.value)
            delta = int(p["amount"]) if p.get("direction") == PaymentDirection.INFLOW.value else -int(p["amount"])
            method_breakdown[m_key] = method_breakdown.get(m_key, 0) + delta

        # Member payment status breakdown from actual live memberships
        all_ms = [
            _serialize_membership(d)
            for d in self.repo.list_memberships(gym_oid)
            if d.get("status") != MembershipStatus.CANCELLED.value
        ]
        total_pending_amount = sum(m.remainingBalance for m in all_ms)

        by_member: Dict[str, List[MembershipResponse]] = {}
        for ms in all_ms:
            by_member.setdefault(ms.memberId, []).append(ms)

        fully_paid_count = 0
        partially_paid_count = 0
        pending_count = 0
        overdue_count = 0

        for member_ms in by_member.values():
            total_fee = sum(m.totalFee for m in member_ms)
            total_paid = sum(m.amountPaid for m in member_ms)
            has_overdue = any(m.paymentStatus == PaymentStatus.OVERDUE for m in member_ms)
            if total_fee == 0 or total_paid >= total_fee:
                fully_paid_count += 1
            elif has_overdue:
                overdue_count += 1
            elif total_paid > 0:
                partially_paid_count += 1
            else:
                pending_count += 1

        recent = [_serialize_payment(d) for d in filtered_payments[:8]]
        return PaymentDashboardStatsResponse(
            totalCollected=total_collected,
            grossInflow=gross_inflow,
            totalReversed=total_reversed,
            totalPendingAmount=total_pending_amount,
            fullyPaidMembersCount=fully_paid_count,
            partiallyPaidMembersCount=partially_paid_count,
            pendingMembersCount=pending_count,
            overdueMembersCount=overdue_count,
            transactionCount=len(filtered_payments),
            methodBreakdown=method_breakdown,
            recentTransactions=recent,
        )

    def get_member_payment_summary(
        self, auth: AuthContext, member_id: str
    ) -> MemberPaymentSummaryResponse:
        gym_oid = ObjectId(auth.gym_id)
        member_doc = self.repo.find_member(gym_oid, member_id)
        if member_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Member not found."})

        ms_docs = [
            _serialize_membership(d)
            for d in self.repo.list_memberships(gym_oid, member_id=str(member_doc["_id"]))
            if d.get("status") != MembershipStatus.CANCELLED.value
        ]
        pay_docs = [
            _serialize_payment(d)
            for d in self.repo.list_payments(gym_oid, member_id=str(member_doc["_id"]), sort_asc=False)
        ]

        total_fee = sum(m.totalFee for m in ms_docs)
        total_paid = sum(m.amountPaid for m in ms_docs)
        outstanding = max(0, total_fee - total_paid)
        any_overdue = any(m.paymentStatus == PaymentStatus.OVERDUE for m in ms_docs)

        if not ms_docs:
            overall_status = PaymentStatus.PENDING
        elif outstanding <= 0:
            overall_status = PaymentStatus.PAID
        elif any_overdue:
            overall_status = PaymentStatus.OVERDUE
        elif total_paid > 0:
            overall_status = PaymentStatus.PARTIAL
        else:
            overall_status = PaymentStatus.PENDING

        return MemberPaymentSummaryResponse(
            member=_serialize_member(member_doc),
            totalMembershipFee=total_fee,
            totalAmountPaid=total_paid,
            outstandingBalance=outstanding,
            paymentStatus=overall_status,
            memberships=ms_docs,
            transactions=pay_docs,
        )

    def get_receipt_pdf(self, auth: AuthContext, payment_id: str) -> tuple[bytes, str]:
        gym_oid = ObjectId(auth.gym_id)
        pay_doc = self.repo.find_payment(gym_oid, payment_id)
        if pay_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Transaction not found."})
        gym_doc = self.auth_repo.find_gym_by_id(gym_oid)
        if gym_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Gym not found."})

        serialized = _serialize_payment(pay_doc).model_dump()
        pdf_bytes = generate_payment_receipt_pdf(gym_doc=gym_doc, payment=serialized)
        filename = f"Receipt-{pay_doc['receiptNumber']}.pdf"
        return pdf_bytes, filename

    def list_audit_logs(self, auth: AuthContext) -> List[AuditLogResponse]:
        if auth.role != UserRole.OWNER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Audit logs are restricted to Gym Owners."},
            )
        docs = self.repo.list_audit_logs(ObjectId(auth.gym_id))
        return [_serialize_audit(d) for d in docs]
