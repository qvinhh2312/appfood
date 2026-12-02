import uuid
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints


class Category(StrEnum):
    restaurant = "restaurant"
    cafe = "cafe"
    fuel = "fuel"
    pharmacy = "pharmacy"
    convenience = "convenience"


class PlaceOut(BaseModel):
    id: uuid.UUID
    name: str
    category: Category
    sub_tags: list[str]
    tags: list[str]  # khoá trong GET /tags
    lat: float
    lng: float
    address: str | None
    distance_m: int | None = None
    is_open: bool | None  # None = chưa rõ giờ mở cửa
    opening_hours: str | None
    trust_score: float | None
    source: str
    data_updated_at: datetime


class SearchResult(BaseModel):
    places: list[PlaceOut]
    total: int  # số quán khớp trong vùng, có thể lớn hơn số trả về
    unknown_hours: int  # bị ẩn khỏi bộ lọc "đang mở" vì chưa rõ giờ


class AddressSuggestion(BaseModel):
    label: str
    ref: str


class LatLng(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class ReverseResult(BaseModel):
    address: str | None


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Text500 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Status = Literal["open", "closed_temp", "closed_perm"]


class AdminPlace(PlaceOut):
    status: Status
    verified_at: datetime | None
    edited_fields: list[str]


class AdminList(BaseModel):
    places: list[AdminPlace]
    total: int


class Progress(BaseModel):
    area: str
    total: int  # quán ăn và cafe đang hoạt động
    verified: int
    with_hours: int
    with_tags: int


class PlaceUpdate(BaseModel):
    """Chỉ trường có gửi lên mới đổi. Chuỗi rỗng nghĩa là xoá (trở về "không rõ")."""

    name: Name | None = None
    category: Category | None = None
    address: Text500 | None = None
    opening_hours: Text500 | None = None
    location: LatLng | None = None
    status: Status | None = None
    tags: list[str] | None = Field(None, max_length=100)


class PlaceCreate(PlaceUpdate):
    name: Name
    category: Category
    location: LatLng
