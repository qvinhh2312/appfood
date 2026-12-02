from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    # Đọc .env ở gốc repo; api/.env (nếu có) ghi đè.
    model_config = SettingsConfigDict(
        env_file=(API_DIR.parent / ".env", API_DIR / ".env"), extra="ignore"
    )

    database_url: str = "postgresql+asyncpg://appfood:appfood@localhost:55432/appfood"
    cors_origins: str = "http://localhost:3000"
    goong_api_key: str = ""
    # Để trống thì tắt toàn bộ /admin.
    admin_token: str = ""


settings = Settings()
