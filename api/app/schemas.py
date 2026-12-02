import uuid
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.tags import allowed_tags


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


class Area(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    radius_m: int = Field(2000, ge=200, le=10_000)


TagList = Annotated[list[str], Field(default_factory=list, max_length=60)]


class Criteria(BaseModel):
    """Bảng tick: bắt buộc, ưu tiên, loại trừ; tag không nằm ở đâu là "không quan tâm"."""

    category: Literal["restaurant", "cafe"]
    required: TagList
    preferred: TagList
    excluded: TagList
    open_now: bool = False  # chỉ quán chắc chắn mở vào giờ đến
    # Giờ dự kiến đến (giờ Việt Nam); trống nghĩa là bây giờ.
    arrive_at: Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")] | None = None
    name_query: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] | None = (
        None
    )
    radius_m: int | None = Field(None, ge=200, le=10_000)

    @model_validator(mode="after")
    def check_tags(self):
        chosen = self.required + self.preferred + self.excluded
        unknown = set(chosen) - allowed_tags(self.category)
        if unknown:
            raise ValueError(f"Tag không dùng cho {self.category}: {', '.join(sorted(unknown))}")
        if len(chosen) != len(set(chosen)):
            raise ValueError("Mỗi tag chỉ được nằm ở một mức")
        return self


class Match(BaseModel):
    place: PlaceOut
    score: float
    matched: list[str]
    missing: list[str]
    guessed: list[str]  # tiêu chí khớp nhờ suy đoán từ tên hoặc dữ liệu OSM


class RankedResult(BaseModel):
    criteria: Criteria
    radius_m: int
    total: int
    matches: list[Match]
    notes: list[str]


class SearchRequest(BaseModel):
    area: Area
    criteria: Criteria


class ChatRequest(BaseModel):
    conversation_id: uuid.UUID | None = None
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    area: Area
    criteria: Criteria | None = None  # trạng thái bảng tick hiện tại
