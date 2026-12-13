import ipaddress
from datetime import datetime
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parents[1]
MIN_SECRET = 16
VN = ZoneInfo("Asia/Ho_Chi_Minh")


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
    report_daily_limit: int = 20  # báo sai và báo cáo mỗi mạng mỗi ngày
    report_daily_limit_total: int = 1000
    suggest_daily_limit: int = 5  # quán mới mỗi mạng mỗi ngày
    suggest_daily_limit_total: int = 200
    # Máy chủ Valhalla; để trống thì tắt chỉ đường trong app.
    routing_url: str = "https://valhalla1.openstreetmap.de"
    route_daily_limit: int = 100
    route_daily_limit_total: int = 2000
    # Chỉ lượt phải hỏi Goong mới bị đếm; câu đã nhớ trong Redis thì không.
    geocode_daily_limit: int = 200
    geocode_daily_limit_total: int = 5000

    # Đọc .env ở gốc repo; api/.env (nếu có) ghi đè.
    model_config = SettingsConfigDict(
        env_file=(API_DIR.parent / ".env", API_DIR / ".env"), extra="ignore"
    )

    database_url: str = "postgresql+asyncpg://appfood:appfood@127.0.0.1:55432/appfood"
    cors_origins: str = "http://localhost:3000"
    goong_api_key: str = ""
    # Chỉ app/jobs/google_check.py dùng; web và API không đụng tới.
    google_maps_api_key: str = ""
    # Ngày bắt đầu pilot (YYYY-MM-DD). Số đo ở /admin chỉ tính lượt tìm và đánh giá từ ngày này,
    # để lượt thử lúc làm app không lẫn vào. Để trống thì tính hết.
    pilot_starts_on: str = ""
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
    # Khoá băm IP (đếm lượt) và khoá băm mã máy (quán đã lưu, gu). Production bắt buộc đặt cả hai.
    ip_hash_secret: str = ""
    device_hash_secret: str = ""
    app_env: Literal["development", "production"] = "development"
    # Dải IP của reverse proxy của mình, cách nhau bằng dấu phẩy (ví dụ "172.18.0.0/16").
    # Chỉ kết nối từ đây mới được tin tiêu đề X-Forwarded-For.
    trusted_proxies: str = ""

    @model_validator(mode="after")
    def safe_to_run(self):
        self.proxy_networks  # noqa: B018  dải IP viết sai thì dừng ngay khi khởi động
        self.pilot_start  # noqa: B018  ngày viết sai thì dừng ngay khi khởi động
        if self.app_env == "production":
            missing = [
                name.upper()
                for name in ("ip_hash_secret", "device_hash_secret")
                if len(getattr(self, name)) < MIN_SECRET
            ]
            if missing:
                raise ValueError(f"Production cần {', '.join(missing)} dài từ {MIN_SECRET} ký tự.")
        return self

    @property
    def pilot_start(self) -> datetime | None:
        if not self.pilot_starts_on.strip():
            return None
        return datetime.fromisoformat(self.pilot_starts_on.strip()).replace(tzinfo=VN)

    @property
    def proxy_networks(self) -> list:
        parts = (p.strip() for p in self.trusted_proxies.split(","))
        return [ipaddress.ip_network(p) for p in parts if p]

    @property
    def chat_enabled(self) -> bool:
        return bool(self.openrouter_api_key or self.anthropic_api_key)


settings = Settings()
