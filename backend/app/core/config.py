from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "EduCore ERP & AI-LMS API"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: Literal["development", "staging", "production"] = "development"
    DEBUG: bool = True

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Supabase
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""

    # AI Engine (used in Phase 2+)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"

    # Dev-only Quick Switch support (or explicit demo preview when Supabase is unconfigured)
    ALLOW_DEV_QUICK_SWITCH: bool = True
    ALLOW_PUBLIC_DEMO_SWITCH: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL and (self.SUPABASE_SERVICE_ROLE_KEY or self.SUPABASE_ANON_KEY))

    @property
    def dev_switch_enabled(self) -> bool:
        if self.ENVIRONMENT == "development" and self.ALLOW_DEV_QUICK_SWITCH:
            return True
        return self.ALLOW_PUBLIC_DEMO_SWITCH and not self.is_supabase_configured


@lru_cache
def get_settings() -> Settings:
    return Settings()
