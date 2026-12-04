from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    # Ảnh đánh giá lưu trên đĩa; đưa lên máy chủ thật thì chuyển sang R2 hoặc S3 (mục 4).
    upload_dir: str = str(API_DIR / "uploads")
    event_daily_limit: int = 600  # lượt ghi nhớ gu mỗi người mỗi ngày
    event_daily_limit_total: int = 50_000
    # Mã ứng dụng OAuth của Google; để trống thì không hiện nút "Đăng nhập bằng Google".
    google_client_id: str = ""
    signup_daily_limit: int = 5  # tài khoản mới mỗi mạng mỗi ngày
    signup_daily_limit_total: int = 300
    login_daily_limit: int = 30  # lần thử đăng nhập mỗi mạng, và mỗi email, mỗi ngày
    login_daily_limit_total: int = 20_000
    review_daily_limit: int = 5  # đánh giá mỗi người mỗi ngày (mục 15)
    review_daily_limit_total: int = 500
    # Máy chủ Valhalla; để trống thì tắt chỉ đường trong app.
    routing_url: str = "https://valhalla1.openstreetmap.de"
    route_daily_limit: int = 100
    route_daily_limit_total: int = 2000

    # Đọc .env ở gốc repo; api/.env (nếu có) ghi đè.
    model_config = SettingsConfigDict(
        env_file=(API_DIR.parent / ".env", API_DIR / ".env"), extra="ignore"
    )

    database_url: str = "postgresql+asyncpg://appfood:appfood@localhost:55432/appfood"
    cors_origins: str = "http://localhost:3000"
    goong_api_key: str = ""
    # Để trống thì tắt toàn bộ /admin.
    admin_token: str = ""

    # Để trống thì tắt chat; bảng tick và tìm theo tiêu chí vẫn chạy.
    anthropic_api_key: str = ""
    # Có key OpenRouter thì gọi Claude qua OpenRouter; CHAT_MODEL khi đó là "anthropic/...".
    openrouter_api_key: str = ""
    chat_model: str = "claude-haiku-5-5"
    chat_effort: str = "low"
    chat_daily_limit: int = 30  # tin nhắn mỗi người mỗi ngày (mục 16)
    chat_daily_limit_total: int = 1000  # trần toàn hệ thống để chặn chi phí tăng vọt
    link_daily_limit: int = 10  # link mỗi người gửi mỗi ngày
    link_daily_limit_total: int = 500
    redis_url: str = "redis://127.0.0.1:56379/0"
    ip_hash_secret: str = ""

    @property
    def chat_enabled(self) -> bool:
        return bool(self.openrouter_api_key or self.anthropic_api_key)


settings = Settings()
