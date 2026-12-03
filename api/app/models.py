import uuid
from datetime import datetime

from geoalchemy2 import Geography
from sqlalchemy import (
    BigInteger,
    Boolean,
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
    source: Mapped[str] = mapped_column(String(16))  # osm | manual | user
    source_id: Mapped[str] = mapped_column(String(64))
    google_place_id: Mapped[str | None] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(32))
    sub_tags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    geom = mapped_column(Geography("POINT", srid=4326, spatial_index=False), nullable=False)
    address: Mapped[str | None] = mapped_column(Text)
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


class PlaceAttribute(Base):
    __tablename__ = "place_attributes"

    place_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
    )
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    source: Mapped[str] = mapped_column(String(16), primary_key=True)
    value: Mapped[str] = mapped_column(Text, server_default="true")
    confidence: Mapped[float] = mapped_column(Float, server_default="1")


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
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
    rating: Mapped[int] = mapped_column(SmallInteger)
    body: Mapped[str | None] = mapped_column("text", Text)
    author_name: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    photos: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)  # gửi ngay tại quán
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    author_hash: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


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
