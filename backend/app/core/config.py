from functools import lru_cache
from typing import List, Literal
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "GymFlow API"
    environment: str = "development"
    port: int = 8000
    cors_origins: str = "http://localhost:5173"

    mongodb_uri: str = ""
    mongodb_db_name: str = "gymflow"

    jwt_access_secret: str = "dev-access-secret-change-in-production-32chars"
    jwt_refresh_secret: str = "dev-refresh-secret-change-in-production-32chars"
    jwt_access_expire_minutes: int = 15
    jwt_refresh_expire_days: int = 14
    bcrypt_rounds: int = 12
    staff_otp_expire_minutes: int = 60
    staff_otp_max_attempts: int = 5

    access_cookie_name: str = "gymflow_access_token"
    refresh_cookie_name: str = "gymflow_refresh_token"

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = "GymFlow <noreply@gymflow.local>"
    email_enabled: bool = False

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def cookie_secure(self) -> bool:
        return self.is_production

    @property
    def cookie_samesite(self) -> Literal["lax", "none"]:
        return "none" if self.is_production else "lax"


@lru_cache
def get_settings() -> Settings:
    return Settings()
