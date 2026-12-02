import uuid
from datetime import datetime

from geoalchemy2 import Geography
from sqlalchemy import DateTime, Float, ForeignKey, SmallInteger, String, Text, func, text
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
