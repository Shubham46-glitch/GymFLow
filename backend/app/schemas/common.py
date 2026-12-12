from enum import Enum


class UserRole(str, Enum):
    OWNER = "OWNER"
    STAFF = "STAFF"


class StaffPermission(str, Enum):
    DASHBOARD_VIEW = "dashboard.view"
    MEMBERS_VIEW = "members.view"
    MEMBERS_CREATE = "members.create"
    MEMBERS_EDIT = "members.edit"
    MEMBERS_DELETE = "members.delete"
    MEMBERSHIPS_VIEW = "memberships.view"
    MEMBERSHIPS_CREATE = "memberships.create"
    MEMBERSHIPS_EDIT = "memberships.edit"
    PAYMENTS_VIEW = "payments.view"
    PAYMENTS_CREATE = "payments.create"
    REPORTS_VIEW = "reports.view"
    STAFF_VIEW = "staff.view"
    STAFF_MANAGE = "staff.manage"
    TASKS_MANAGE = "tasks.manage"
    SETTINGS_MANAGE = "settings.manage"


class SalaryType(str, Enum):
    MONTHLY = "MONTHLY"
    HOURLY = "HOURLY"


class TaskPriority(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    URGENT = "URGENT"


class TaskStatus(str, Enum):
    PENDING = "PENDING"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    OVERDUE = "OVERDUE"


class RegistrationStatus(str, Enum):
    PENDING_REGISTRATION = "PENDING_REGISTRATION"
    ACTIVE = "ACTIVE"
    REVOKED = "REVOKED"


class PlanType(str, Enum):
    MONTHLY = "MONTHLY"
    QUARTERLY = "QUARTERLY"
    SIX_MONTH = "SIX_MONTH"
    YEARLY = "YEARLY"
    CUSTOM = "CUSTOM"


class DurationUnit(str, Enum):
    DAYS = "DAYS"
    MONTHS = "MONTHS"


class MembershipStatus(str, Enum):
    ACTIVE = "ACTIVE"
    FROZEN = "FROZEN"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class PaymentStatus(str, Enum):
    PENDING = "PENDING"
    PARTIAL = "PARTIAL"
    PAID = "PAID"
    OVERDUE = "OVERDUE"


class PaymentMethod(str, Enum):
    CASH = "CASH"
    UPI = "UPI"
    CARD = "CARD"
    BANK_TRANSFER = "BANK_TRANSFER"
    OTHER = "OTHER"


class PaymentEntryType(str, Enum):
    PAYMENT = "PAYMENT"
    REVERSAL = "REVERSAL"
    ADJUSTMENT = "ADJUSTMENT"


class PaymentDirection(str, Enum):
    INFLOW = "INFLOW"
    OUTFLOW = "OUTFLOW"
