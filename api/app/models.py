import uuid
from datetime import date, datetime

from geoalchemy2 import Geography
from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, INT4MULTIRANGE, JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Place(Base):
    __tablename__ = "places"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    source: Mapped[str] = mapped_column(String(16))  # osm | overture | chain | manual | user
    source_id: Mapped[str] = mapped_column(String(64))
    google_place_id: Mapped[str | None] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(32))
    sub_tags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    geom = mapped_column(Geography("POINT", srid=4326, spatial_index=False), nullable=False)
    address: Mapped[str | None] = mapped_column(Text)
    # Phường theo ranh giới OpenStreetMap (app/jobs/import_wards.py); NULL = chưa tra được.
    ward: Mapped[str | None] = mapped_column(String(80))
    # Quán lấy từ Overture: bộ dữ liệu gốc ("meta", "AllThePlaces"...) và ngày bộ đó ghi.
    origin: Mapped[str | None] = mapped_column(String(64))
    source_date: Mapped[date | None] = mapped_column(Date)
    # Số nguồn cùng ghi nơi này (app/jobs/auto_verify.py); NULL = chưa đối chiếu.
    source_count: Mapped[int | None] = mapped_column(SmallInteger)
    # Đối chiếu với danh sách trên web của chuỗi (app/jobs/import_chains.py).
    chain_listed: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    price_level: Mapped[int | None] = mapped_column(SmallInteger)
    opening_hours: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    # Phút trong tuần (0 = 00:00 thứ Hai, giờ Việt Nam). NULL = không rõ giờ.
    open_minutes = mapped_column(INT4MULTIRANGE)
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    trust_score: Mapped[float | None] = mapped_column(Float)
    data_updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # Trường đã sửa tay, job nhập OSM không ghi đè.
    edited_fields: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verify_source: Mapped[str | None] = mapped_column(String(8))  # xem schemas.VerifySource
    # Máy tự kiểm (app/jobs/auto_verify.py): ok | review | conflict. Không phải người đã kiểm.
    auto_status: Mapped[str | None] = mapped_column(String(8))
    auto_score: Mapped[int | None] = mapped_column(SmallInteger)  # 0 đến 100
    auto_priority: Mapped[int | None] = mapped_column(Integer)  # lớn hơn thì người xem trước
    auto_checks: Mapped[list | None] = mapped_column(JSONB(none_as_null=True))
    auto_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PlaceAttribute(Base):
    __tablename__ = "place_attributes"

    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    source: Mapped[str] = mapped_column(String(16), primary_key=True)
    value: Mapped[str] = mapped_column(Text, server_default="true")
    confidence: Mapped[float] = mapped_column(Float, server_default="1")


class User(Base):
    """Tài khoản. Chỉ giữ những gì người dùng tự khai, xoá tài khoản là xoá hết."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(String(40))
    birth_year: Mapped[int] = mapped_column(SmallInteger)
    gender: Mapped[str | None] = mapped_column(String(8))  # nam | nu | khac
    likes: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)  # khoá trong app/people.py
    note: Mapped[str | None] = mapped_column(String(200))
    # Nhu cầu tự khai (ngân sách, phương tiện...): xem schemas.Prefs.
    prefs: Mapped[dict] = mapped_column(JSONB, default=dict)
    # Mã người dùng của Google; password_hash rỗng khi chỉ đăng nhập bằng Google.
    google_sub: Mapped[str | None] = mapped_column(String(64), unique=True)
    # Người dùng tự bật thì người khác mới xem được trang và theo dõi.
    public: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # Tài khoản của đội khảo sát: đánh giá được ghi nhãn riêng.
    team: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # Mã máy gắn với tài khoản: quán đã lưu đi theo người dùng sang máy khác.
    device: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), unique=True)
    device_hash: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Session(Base):
    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Follow(Base):
    __tablename__ = "follows"

    follower_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    followee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Block(Base):
    """Người chặn không còn thấy người bị chặn, và người bị chặn không xem được trang họ."""

    __tablename__ = "blocks"

    blocker_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    blocked_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Report(Base):
    """Báo sai thông tin quán, hoặc báo cáo một đánh giá, một người; chờ người quản trị xử lý."""

    __tablename__ = "reports"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    kind: Mapped[str] = mapped_column(String(8))  # place | review | person
    place_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("places.id", ondelete="CASCADE"))
    review_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("reviews.id", ondelete="CASCADE")
    )
    person_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    reason: Mapped[str] = mapped_column(String(24))
    note: Mapped[str | None] = mapped_column(String(300))
    reporter_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    reporter_hash: Mapped[str] = mapped_column(String(64))
    net_hash: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(10), server_default="open")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AdminAction(Base):
    """Nhật ký việc người quản trị đã làm."""

    __tablename__ = "admin_actions"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    action: Mapped[str] = mapped_column(String(32))
    target_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    detail: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SearchSession(Base):
    """Một lượt tìm và điều đã trả về, để đo ô tìm có giúp được không."""

    __tablename__ = "search_sessions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    source: Mapped[str] = mapped_column(String(8))  # box | criteria | chat
    # Mã máy đã băm, chỉ khi người tìm đăng nhập hoặc đã đồng ý ghi nhớ gu.
    actor: Mapped[str | None] = mapped_column(String(64))
    query: Mapped[str | None] = mapped_column(String(100))
    filters: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    lat: Mapped[float] = mapped_column(Numeric(6, 3, asdecimal=False))
    lng: Mapped[float] = mapped_column(Numeric(6, 3, asdecimal=False))
    radius_m: Mapped[int] = mapped_column(Integer)
    results: Mapped[int] = mapped_column(Integer)
    took_ms: Mapped[int | None] = mapped_column(Integer)
    ranking_version: Mapped[str] = mapped_column(String(24))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SearchImpression(Base):
    __tablename__ = "search_impressions"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("search_sessions.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    place_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("places.id", ondelete="CASCADE"))
    score: Mapped[float | None] = mapped_column(Float)
    reason: Mapped[str | None] = mapped_column(String(300))


class SearchEvent(Base):
    """Người tìm đã chạm gì trong danh sách của một lượt tìm."""

    __tablename__ = "search_events"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("search_sessions.id", ondelete="CASCADE"), primary_key=True
    )
    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(10), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PlaceList(Base):
    """Danh sách quán người dùng tự đặt tên."""

    __tablename__ = "lists"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(60))
    share_token: Mapped[str | None] = mapped_column(String(32), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ListItem(Base):
    __tablename__ = "list_items"

    list_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("lists.id", ondelete="CASCADE"), primary_key=True
    )
    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PlaceNote(Base):
    """Ghi chú riêng của người dùng cho một quán; chỉ họ thấy."""

    __tablename__ = "place_notes"

    user_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    note: Mapped[str] = mapped_column(String(300))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    # Chỉ cuộc của người đã đăng nhập mới có chủ, tiêu đề và hiện trong lịch sử.
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str | None] = mapped_column(String(120))
    log: Mapped[list] = mapped_column(JSONB, default=list)  # những gì đã hiện trên màn hình
    # Đổi system prompt hoặc tool thì không nối tiếp cuộc cũ được.
    prompt_version: Mapped[str] = mapped_column(String(16))
    refs: Mapped[list] = mapped_column(JSONB, default=list)  # [[place_id, tên]], P1 là phần tử đầu
    turns: Mapped[int] = mapped_column(Integer, default=0)
    input_tokens: Mapped[int] = mapped_column(BigInteger, default=0)
    output_tokens: Mapped[int] = mapped_column(BigInteger, default=0)
    cache_read_tokens: Mapped[int] = mapped_column(BigInteger, default=0)
    cache_write_tokens: Mapped[int] = mapped_column(BigInteger, default=0)
    cost_usd: Mapped[float] = mapped_column(Numeric(12, 6, asdecimal=False), default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Message(Base):
    __tablename__ = "messages"

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True
    )
    seq: Mapped[int] = mapped_column(Integer, primary_key=True)
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[list] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SocialLink(Base):
    """Một bài TikTok hoặc Facebook được gửi vào; chỉ bài đã duyệt mới hiện cho người dùng."""

    __tablename__ = "social_links"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    platform: Mapped[str] = mapped_column(String(16))  # tiktok | facebook
    url: Mapped[str] = mapped_column(Text, unique=True)
    author: Mapped[str | None] = mapped_column(Text)
    caption: Mapped[str | None] = mapped_column(Text)
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    submitted_by: Mapped[str] = mapped_column(String(16))  # admin | public
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Mention(Base):
    __tablename__ = "mentions"

    link_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("social_links.id", ondelete="CASCADE"), primary_key=True
    )
    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    # Khoá tag người đăng gợi ý quán này cho (ví dụ ngoi_hoc).
    purposes: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))


class Review(Base):
    """Đánh giá kèm ảnh của người dùng; chỉ bản đã duyệt mới hiện."""

    __tablename__ = "reviews"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    place_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("places.id", ondelete="CASCADE"))
    rating: Mapped[float] = mapped_column(Numeric(2, 1, asdecimal=False))  # nửa sao
    body: Mapped[str | None] = mapped_column("text", Text)
    author_name: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    # Điểm 1 tới 5 từng khía cạnh đọc từ chữ viết, chấm lúc duyệt (services/aspects.py).
    aspects: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    # Người viết chọn Tốt (true) hay Không tốt (false) cho từng mã tiêu chí.
    criteria: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    criteria_version: Mapped[int | None] = mapped_column(SmallInteger)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    photos: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)  # gửi ngay tại quán
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    author_hash: Mapped[str] = mapped_column(String(64))
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PlaceSuggestion(Base):
    """Quán người dùng biết mà bản đồ chưa có; duyệt xong mới thành quán thật."""

    __tablename__ = "place_suggestions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(16))  # restaurant | cafe
    geom = mapped_column(Geography("POINT", srid=4326, spatial_index=False), nullable=False)
    address: Mapped[str | None] = mapped_column(Text)
    opening_hours: Mapped[str | None] = mapped_column(Text)  # chuỗi kiểu OSM: "Mo-Su 07:00-22:00"
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    rating: Mapped[float] = mapped_column(Numeric(2, 1, asdecimal=False))
    body: Mapped[str | None] = mapped_column("text", Text)
    photos: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    author_name: Mapped[str | None] = mapped_column(Text)
    # người gửi để lại: email, Zalo, số điện thoại
    contact: Mapped[str | None] = mapped_column(Text)
    # loại "other" do người dùng tự ghi (tạp hóa, trạm xăng...)
    kind_note: Mapped[str | None] = mapped_column(Text)
    # Tick Tốt / Không tốt theo bộ tiêu chí của loại quán: {mã: true | false}
    criteria: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    # Loại "other": điều quán hợp với ai, người dùng tự ghi
    purpose_note: Mapped[str | None] = mapped_column(Text)
    author_hash: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    place_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("places.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ReviewHelpful(Base):
    """Người đăng nhập thấy đánh giá này hữu ích. Dùng để xếp đánh giá và ảnh."""

    __tablename__ = "review_helpful"

    review_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("reviews.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReviewCriterion(Base):
    """Một tiêu chí người viết đánh giá chọn Tốt, Không tốt hoặc Không để ý."""

    __tablename__ = "review_criteria"

    category: Mapped[str] = mapped_column(String(16), primary_key=True)
    version: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    group_label: Mapped[str] = mapped_column(String(40))
    label: Mapped[str] = mapped_column(String(60))
    hint: Mapped[str] = mapped_column(String(120))
    tag: Mapped[str | None] = mapped_column(String(40))
    position: Mapped[int] = mapped_column(SmallInteger)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Interaction(Base):
    """Một việc người dùng ẩn danh làm với một quán, dùng để gợi ý theo gu."""

    __tablename__ = "interactions"

    user_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(16), primary_key=True)
    value: Mapped[int | None] = mapped_column(SmallInteger)
    net_hash: Mapped[str] = mapped_column(String(64))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PlaceCount(Base):
    """Lượt quan tâm đếm gộp theo quán và ngày, không gắn với người nào."""

    __tablename__ = "place_counts"

    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    views: Mapped[int] = mapped_column(Integer, server_default="0")
    directions: Mapped[int] = mapped_column(Integer, server_default="0")
