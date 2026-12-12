import re
from typing import List
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator
from app.schemas.common import UserRole


class OwnerRegisterRequest(BaseModel):
    gymName: str = Field(..., min_length=2, max_length=120)
    ownerName: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("gymName", "ownerName")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, value: str) -> str:
        if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
            raise ValueError("Password must include at least one letter and one number.")
        return value


class StaffRegisterRequest(BaseModel):
    staffId: str = Field(..., min_length=4, max_length=32)
    email: EmailStr
    otp: str = Field(..., min_length=6, max_length=6)
    password: str = Field(..., min_length=8, max_length=128)
    confirmPassword: str = Field(..., min_length=8, max_length=128)

    @field_validator("staffId")
    @classmethod
    def normalize_staff_id(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) < 4:
            raise ValueError("Enter a valid Staff ID.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("otp")
    @classmethod
    def validate_otp(cls, value: str) -> str:
        cleaned = value.strip()
        if not re.fullmatch(r"\d{6}", cleaned):
            raise ValueError("OTP must be a 6-digit numeric code.")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, value: str) -> str:
        if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
            raise ValueError("Password must include at least one letter and one number.")
        return value

    @model_validator(mode="after")
    def verify_passwords_match(self):
        if self.password != self.confirmPassword:
            raise ValueError("Passwords do not match.")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)
    role: UserRole | None = None

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class AuthUserResponse(BaseModel):
    id: str
    gymId: str
    staffId: str | None = None
    name: str
    email: str
    phone: str | None = None
    designation: str | None = None
    role: UserRole
    permissions: List[str] = Field(default_factory=list)
    isActive: bool
    profilePhotoUrl: str | None = None


class GymSummaryResponse(BaseModel):
    id: str
    name: str
    phone: str
    email: str
    address: str
    timezone: str
    currency: str
    status: str


class AuthSessionResponse(BaseModel):
    user: AuthUserResponse
    gym: GymSummaryResponse
