from html import escape
import logging
from typing import List, Literal
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from pymongo.database import Database
from app.core.config import get_settings
from app.db.mongo import get_database
from app.deps.auth import AuthContext, get_current_auth, require_any_permission
from app.repositories.auth_repository import AuthRepository
from app.schemas.common import StaffPermission
from app.services.activity_logger import log_staff_activity
from app.services.email_service import get_configured_sender, send_email
from app.services.receipt_service import generate_enrollment_bill_pdf

logger = logging.getLogger("gymflow.email")
router = APIRouter(prefix="/notifications", tags=["Notifications"])


class MembershipEmailRequest(BaseModel):
    emailType: Literal["WELCOME", "RENEWAL"] = "WELCOME"
    recipientEmail: EmailStr
    memberName: str = Field(..., min_length=1, max_length=120)
    memberCode: str = Field(..., min_length=1, max_length=40)
    planName: str = Field(..., min_length=1, max_length=120)
    tierLabel: str | None = Field(default=None, max_length=60)
    benefits: List[str] = Field(default_factory=list, max_length=20)
    startDate: str = Field(..., min_length=4, max_length=32)
    endDate: str = Field(..., min_length=4, max_length=32)
    totalFee: int = Field(..., ge=0)
    amountPaid: int = Field(..., ge=0)
    remainingBalance: int = Field(..., ge=0)
    paymentDueDate: str | None = Field(default=None, max_length=32)
    isOverdue: bool = False
    currency: str = Field(default="INR", min_length=3, max_length=6)
    attachBill: bool = True
    receiptNumber: str | None = Field(default=None, max_length=60)
    transactionId: str | None = Field(default=None, max_length=60)
    paymentMethod: str | None = Field(default=None, max_length=32)
    paymentDate: str | None = Field(default=None, max_length=32)
    recordedByName: str | None = Field(default=None, max_length=120)


class ReminderEmailRequest(BaseModel):
    notificationType: Literal[
        "EXPIRY_7_DAY",
        "EXPIRY_2_DAY",
        "EXPIRY_DAY",
        "EXPIRED",
        "PENDING_FEE",
    ]
    recipientEmail: EmailStr
    memberName: str = Field(..., min_length=1, max_length=120)
    memberCode: str = Field(..., min_length=1, max_length=40)
    planName: str = Field(..., min_length=1, max_length=120)
    endDate: str = Field(..., min_length=4, max_length=32)
    totalFee: int = Field(..., ge=0)
    amountPaid: int = Field(..., ge=0)
    remainingBalance: int = Field(..., ge=0)
    paymentDueDate: str | None = Field(default=None, max_length=32)
    isOverdue: bool = False
    currency: str = Field(default="INR", min_length=3, max_length=6)
    attachBill: bool = True
    receiptNumber: str | None = Field(default=None, max_length=60)
    transactionId: str | None = Field(default=None, max_length=60)
    paymentMethod: str | None = Field(default=None, max_length=32)
    paymentDate: str | None = Field(default=None, max_length=32)
    recordedByName: str | None = Field(default=None, max_length=120)


def _format_minor(amount_minor: int, currency: str) -> str:
    major = amount_minor / 100
    formatted = f"{major:,.0f}" if major.is_integer() else f"{major:,.2f}"
    prefix = "₹" if currency.upper() == "INR" else f"{currency.upper()} "
    return f"{prefix}{formatted}"


def _deliver_gym_email(
    *,
    recipient: str,
    subject: str,
    html_body: str,
    log_tag: str,
    gym_name: str,
    member_code: str,
    plan_name: str,
    pdf_attachment: tuple[str, bytes] | None = None,
) -> tuple[bool, str | None]:
    settings = get_settings()
    sent = False
    error_msg: str | None = None
    try:
        sent = send_email(recipient, subject, html_body, pdf_attachment=pdf_attachment)
        if not sent and not settings.is_production:
            logger.info(
                "[DEV %s] gym=%s member=%s email=%s plan=%s",
                log_tag,
                gym_name,
                member_code,
                recipient,
                plan_name,
            )
            error_msg = "SMTP email is disabled or unconfigured."
    except Exception as exc:
        logger.warning("Failed to send %s to %s: %s", log_tag, recipient, exc)
        error_msg = "Failed to deliver email via SMTP server."
    return sent, error_msg


@router.post("/membership-email")
def send_membership_confirmation_email(
    payload: MembershipEmailRequest,
    auth: AuthContext = Depends(
        require_any_permission(
            StaffPermission.MEMBERSHIPS_CREATE,
            StaffPermission.MEMBERSHIPS_EDIT,
        )
    ),
    db: Database = Depends(get_database),
):
    gym_doc = AuthRepository(db).find_gym_by_id(ObjectId(auth.gym_id))
    if gym_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Gym not found."},
        )

    gym_name = str(gym_doc.get("name", "GymFlow"))
    currency = str(payload.currency or gym_doc.get("currency", "INR"))
    is_renewal = payload.emailType == "RENEWAL"

    actor = AuthRepository(db).find_user_by_id(auth.user_id)
    recorded_by = payload.recordedByName or (actor["name"] if actor else "Staff")
    bill_number = payload.receiptNumber or f"BILL-{payload.memberCode}-{payload.startDate.replace('-', '')}"
    method_label = (
        payload.paymentMethod.replace("_", " ")
        if payload.paymentMethod
        else ("Pending Settlement" if payload.amountPaid == 0 else "UPI")
    )

    subject = (
        f"{gym_name} — Renewal Confirmed & Bill ({payload.planName})"
        if is_renewal
        else f"Welcome to {gym_name} — Enrollment Bill & Plan Confirmation ({payload.planName})"
    )

    benefits_html = ""
    cleaned_benefits = [b.strip() for b in payload.benefits if b.strip()]
    if cleaned_benefits:
        items = "".join(f"<li>{escape(item)}</li>" for item in cleaned_benefits)
        benefits_html = f"<p><strong>Included Benefits:</strong></p><ul>{items}</ul>"

    tier_suffix = f" ({escape(payload.tierLabel)})" if payload.tierLabel else ""
    heading = (
        f"Your membership at <strong>{escape(gym_name)}</strong> has been renewed."
        if is_renewal
        else f"Welcome to <strong>{escape(gym_name)}</strong>! You are officially enrolled."
    )
    due_row_html = (
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Payment Due Date</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;\">{escape(payload.paymentDueDate)}</td></tr>"
        if payload.paymentDueDate and payload.remainingBalance > 0
        else ""
    )
    txn_row_html = (
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Transaction ID</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-family:monospace;\">{escape(payload.transactionId)}</td></tr>"
        if payload.transactionId
        else ""
    )

    bill_attach_note = (
        "<p style=\"color:#4B5563;font-size:13px;\">Your official <strong>PDF Enrollment Bill</strong> is attached to this email for your records.</p>"
        if payload.attachBill
        else ""
    )

    html_body = (
        f"<p>Hello {escape(payload.memberName)},</p>"
        f"<p>{heading}</p>"
        "<table style=\"width:100%;max-width:520px;border-collapse:collapse;margin:14px 0;border:1px solid #E5E7EB;\">"
        "<thead><tr>"
        "<th colspan=\"2\" style=\"background:#111317;color:#F8FAFC;text-align:left;padding:10px 12px;font-size:13px;\">"
        f"GYM ENROLLMENT BILL &bull; {escape(bill_number)}</th></tr></thead>"
        "<tbody>"
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Member ID</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;\">{escape(payload.memberCode)}</td></tr>"
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Membership Plan</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-weight:600;\">{escape(payload.planName)}{tier_suffix}</td></tr>"
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Plan Validity</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;\">{escape(payload.startDate)} to {escape(payload.endDate)}</td></tr>"
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Payment Method</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;\">{escape(method_label)}</td></tr>"
        f"{txn_row_html}"
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Total Membership Fee</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;\">{escape(_format_minor(payload.totalFee, currency))}</td></tr>"
        f"<tr style=\"background:#FFF7ED;\"><td style=\"padding:8px 10px;border-bottom:1px solid #E5E7EB;font-weight:700;color:#111827;\">Amount Paid</td>"
        f"<td style=\"padding:8px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-weight:700;color:#EA580C;\">{escape(_format_minor(payload.amountPaid, currency))}</td></tr>"
        f"<tr><td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;color:#4B5563;\">Remaining Balance</td>"
        f"<td style=\"padding:6px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-weight:600;\">{escape(_format_minor(payload.remainingBalance, currency))}</td></tr>"
        f"{due_row_html}"
        "</tbody></table>"
        f"{bill_attach_note}"
        f"{benefits_html}"
        f"<p>See you on the floor!<br/>Team {escape(gym_name)}</p>"
    )

    recipient = str(payload.recipientEmail).strip().lower()
    pdf_attachment: tuple[str, bytes] | None = None
    bill_filename: str | None = None
    if payload.attachBill:
        bill_filename = f"{bill_number}.pdf"
        bill_bytes = generate_enrollment_bill_pdf(
            gym_doc=gym_doc,
            bill={
                **payload.model_dump(),
                "recipientEmail": recipient,
                "recordedByName": recorded_by,
                "receiptNumber": bill_number,
            },
        )
        pdf_attachment = (bill_filename, bill_bytes)

    sent, error_msg = _deliver_gym_email(
        recipient=recipient,
        subject=subject,
        html_body=html_body,
        log_tag=f"MEMBERSHIP EMAIL ({payload.emailType})",
        gym_name=gym_name,
        member_code=payload.memberCode,
        plan_name=payload.planName,
        pdf_attachment=pdf_attachment,
    )
    if sent:
        log_staff_activity(
            db,
            gym_id=ObjectId(auth.gym_id),
            actor_user_id=auth.user_id,
            actor_name=actor["name"] if actor else "User",
            actor_role=auth.role.value,
            action_type="MEMBERSHIP_EMAIL_SENT",
            description=f"Sent {payload.emailType.lower()} email with bill ({bill_number}) to {payload.memberName} ({recipient}).",
            entity_type="NOTIFICATION",
            entity_id=payload.memberCode,
        )

    return {
        "success": True,
        "data": {
            "sent": sent,
            "recipientEmail": recipient,
            "emailType": payload.emailType,
            "billAttached": bool(pdf_attachment),
            "billFilename": bill_filename,
            "error": error_msg,
        },
    }


REMINDER_COPY: dict[str, tuple[str, str]] = {
    "EXPIRY_7_DAY": (
        "Membership Expiring in 7 Days",
        "Your gym membership is scheduled to expire in <strong>7 days</strong>. Renew early to keep uninterrupted floor access.",
    ),
    "EXPIRY_2_DAY": (
        "Membership Expiring in 2 Days",
        "Friendly reminder: your gym membership expires in <strong>2 days</strong>. Contact the gym desk or visit soon to renew.",
    ),
    "EXPIRY_DAY": (
        "Membership Expires Today",
        "Your gym membership <strong>expires today</strong>. Renew at the desk to continue your workouts without interruption.",
    ),
    "EXPIRED": (
        "Membership Expired Notice",
        "Your gym membership has <strong>expired</strong>. Visit the front desk anytime to reactivate your plan.",
    ),
    "PENDING_FEE": (
        "Pending Membership Fee Reminder",
        "This is a friendly reminder regarding the <strong>remaining balance</strong> on your gym membership.",
    ),
}


@router.post("/reminder-email")
def send_reminder_email(
    payload: ReminderEmailRequest,
    auth: AuthContext = Depends(
        require_any_permission(
            StaffPermission.SETTINGS_MANAGE,
            StaffPermission.MEMBERSHIPS_EDIT,
            StaffPermission.MEMBERSHIPS_CREATE,
            StaffPermission.PAYMENTS_CREATE,
        )
    ),
    db: Database = Depends(get_database),
):
    gym_doc = AuthRepository(db).find_gym_by_id(ObjectId(auth.gym_id))
    if gym_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Gym not found."},
        )

    gym_name = str(gym_doc.get("name", "GymFlow"))
    currency = str(payload.currency or gym_doc.get("currency", "INR"))
    title, lead = REMINDER_COPY[payload.notificationType]
    if payload.notificationType == "PENDING_FEE" and payload.isOverdue:
        title = "Overdue Membership Fee Reminder"
        lead = (
            "Your gym membership payment is <strong>overdue</strong>. "
            "Please settle the remaining balance at your earliest convenience."
        )
    subject = f"{gym_name} — {title} ({payload.planName})"

    due_row = (
        f"<strong>Payment Due Date:</strong> {escape(payload.paymentDueDate)}<br/>"
        if payload.paymentDueDate
        else ""
    )
    balance_row = (
        f"<strong>Remaining Balance:</strong> {escape(_format_minor(payload.remainingBalance, currency))}<br/>"
        if payload.remainingBalance > 0
        else ""
    )

    html_body = (
        f"<p>Hello {escape(payload.memberName)},</p>"
        f"<p>{lead}</p>"
        "<p>"
        f"<strong>Member ID:</strong> {escape(payload.memberCode)}<br/>"
        f"<strong>Plan:</strong> {escape(payload.planName)}<br/>"
        f"<strong>Expiry Date:</strong> {escape(payload.endDate)}<br/>"
        f"{due_row}"
        f"<strong>Total Fee:</strong> {escape(_format_minor(payload.totalFee, currency))}<br/>"
        f"<strong>Paid:</strong> {escape(_format_minor(payload.amountPaid, currency))}<br/>"
        f"{balance_row}"
        "</p>"
        f"<p>Thank you for training with <strong>{escape(gym_name)}</strong>!</p>"
    )

    recipient = str(payload.recipientEmail).strip().lower()
    sent, error_msg = _deliver_gym_email(
        recipient=recipient,
        subject=subject,
        html_body=html_body,
        log_tag=f"REMINDER EMAIL ({payload.notificationType})",
        gym_name=gym_name,
        member_code=payload.memberCode,
        plan_name=payload.planName,
    )
    if sent:
        actor = AuthRepository(db).find_user_by_id(auth.user_id)
        action_kind = "FEE_EMAIL_SENT" if payload.notificationType == "PENDING_FEE" else "EXPIRY_EMAIL_SENT"
        log_staff_activity(
            db,
            gym_id=ObjectId(auth.gym_id),
            actor_user_id=auth.user_id,
            actor_name=actor["name"] if actor else "User",
            actor_role=auth.role.value,
            action_type=action_kind,
            description=f"Sent {payload.notificationType.replace('_', ' ').lower()} email to {payload.memberName} ({recipient}).",
            entity_type="NOTIFICATION",
            entity_id=payload.memberCode,
        )

    return {
        "success": True,
        "data": {
            "sent": sent,
            "recipientEmail": recipient,
            "notificationType": payload.notificationType,
            "error": error_msg,
        },
    }


class OccasionRecipient(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr


class OccasionEmailRequest(BaseModel):
    occasionTitle: str = Field(..., min_length=2, max_length=80)
    subject: str = Field(..., min_length=2, max_length=140)
    message: str = Field(..., min_length=4, max_length=2000)
    recipients: List[OccasionRecipient] = Field(..., min_length=1, max_length=200)


@router.post("/occasion-email")
def send_occasion_email(
    payload: OccasionEmailRequest,
    auth: AuthContext = Depends(require_any_permission(StaffPermission.SETTINGS_MANAGE)),
    db: Database = Depends(get_database),
):
    gym_doc = AuthRepository(db).find_gym_by_id(ObjectId(auth.gym_id))
    if gym_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Gym not found."},
        )

    gym_name = str(gym_doc.get("name", "GymFlow"))
    formatted_msg = "<br/>".join(escape(line) for line in payload.message.strip().splitlines())
    subject_line = f"{gym_name} — {payload.subject.strip()}"

    seen: set[str] = set()
    results = []
    sent_count = 0
    failed_count = 0

    for rec in payload.recipients:
        recipient = str(rec.email).strip().lower()
        if recipient in seen:
            continue
        seen.add(recipient)

        html_body = (
            f"<p>Hello {escape(rec.name.strip())},</p>"
            f"<p><strong>{escape(payload.occasionTitle.strip())}</strong></p>"
            f"<p>{formatted_msg}</p>"
            f"<p>Warm regards,<br/><strong>Team {escape(gym_name)}</strong></p>"
        )
        sent, err = _deliver_gym_email(
            recipient=recipient,
            subject=subject_line,
            html_body=html_body,
            log_tag="OCCASION EMAIL",
            gym_name=gym_name,
            member_code=payload.occasionTitle.strip(),
            plan_name=payload.subject.strip(),
        )
        if sent:
            sent_count += 1
        else:
            failed_count += 1
        results.append(
            {
                "name": rec.name.strip(),
                "email": recipient,
                "sent": sent,
                "error": err,
            }
        )

    return {
        "success": True,
        "data": {
            "sentCount": sent_count,
            "failedCount": failed_count,
            "results": results,
        },
    }


@router.get("/sender-info")
def get_email_sender_info(
    auth: AuthContext = Depends(get_current_auth),
    db: Database = Depends(get_database),
):
    """Return the active From email address (without secrets) for compose dialogs."""
    gym_doc = AuthRepository(db).find_gym_by_id(ObjectId(auth.gym_id))
    gym_name = str(gym_doc.get("name", "GymFlow")) if gym_doc else "GymFlow"
    gym_email = str(gym_doc.get("email", "") or "").strip() if gym_doc else ""
    from_header, resolved_addr, enabled = get_configured_sender()
    if resolved_addr == "noreply@gymflow.local" and gym_email:
        resolved_addr = gym_email
        from_header = f"{gym_name} <{gym_email}>"
    return {
        "success": True,
        "data": {
            "fromHeader": from_header,
            "fromEmail": resolved_addr,
            "emailEnabled": enabled,
        },
    }


class CustomFeeEmailRequest(BaseModel):
    recipientEmail: EmailStr
    memberName: str = Field(..., min_length=1, max_length=120)
    memberCode: str = Field(..., min_length=1, max_length=40)
    subject: str = Field(..., min_length=2, max_length=160)
    message: str = Field(..., min_length=4, max_length=3000)
    notificationType: str | None = Field(default=None, max_length=40)


@router.post("/custom-fee-email")
def send_custom_fee_email(
    payload: CustomFeeEmailRequest,
    auth: AuthContext = Depends(
        require_any_permission(
            StaffPermission.PAYMENTS_CREATE,
            StaffPermission.MEMBERSHIPS_EDIT,
            StaffPermission.MEMBERSHIPS_CREATE,
            StaffPermission.SETTINGS_MANAGE,
        )
    ),
    db: Database = Depends(get_database),
):
    gym_doc = AuthRepository(db).find_gym_by_id(ObjectId(auth.gym_id))
    if gym_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Gym not found."},
        )

    gym_name = str(gym_doc.get("name", "GymFlow"))
    from_header, from_email, _ = get_configured_sender()
    recipient = str(payload.recipientEmail).strip().lower()
    subject_clean = payload.subject.strip()
    formatted_msg = "<br/>".join(escape(line) for line in payload.message.strip().splitlines())

    html_body = (
        f"<p>{formatted_msg}</p>"
        f"<p>Warm regards,<br/><strong>Team {escape(gym_name)}</strong></p>"
    )

    sent, error_msg = _deliver_gym_email(
        recipient=recipient,
        subject=subject_clean,
        html_body=html_body,
        log_tag="CUSTOM FEE EMAIL",
        gym_name=gym_name,
        member_code=payload.memberCode,
        plan_name=subject_clean,
    )
    if sent:
        actor = AuthRepository(db).find_user_by_id(auth.user_id)
        is_expiry = (
            (payload.notificationType or "").startswith("EXPIR")
            or "expir" in subject_clean.lower()
        )
        log_staff_activity(
            db,
            gym_id=ObjectId(auth.gym_id),
            actor_user_id=auth.user_id,
            actor_name=actor["name"] if actor else "User",
            actor_role=auth.role.value,
            action_type="EXPIRY_EMAIL_SENT" if is_expiry else "FEE_EMAIL_SENT",
            description=f"Sent email '{subject_clean}' to {payload.memberName} ({recipient}).",
            entity_type="NOTIFICATION",
            entity_id=payload.memberCode,
        )

    return {
        "success": True,
        "data": {
            "sent": sent,
            "fromHeader": from_header,
            "fromEmail": from_email,
            "recipientEmail": recipient,
            "subject": subject_clean,
            "error": error_msg,
        },
    }
