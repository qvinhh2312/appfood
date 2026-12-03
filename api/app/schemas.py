import uuid
from datetime import date, datetime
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


Platform = Literal["tiktok", "facebook"]


class MentionOut(BaseModel):
    """Một bài đăng đã duyệt có gợi ý quán này."""

    platform: Platform
    url: str
    author: str | None
    purposes: list[str]  # khoá trong GET /tags
    posted_at: datetime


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
    mentions: list[MentionOut] = []
    recent_sources: int = 0  # số người đăng khác nhau trong 30 ngày
    rating: float | None = None  # trung bình đánh giá đã duyệt trong app
    review_count: int = 0
    cover: str | None = None  # tên ảnh mới nhất, xem ở /photos/{tên}
    review_tags: dict[str, int] = {}  # đặc điểm và số đánh giá xác nhận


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


Clock = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


class Criteria(BaseModel):
    """Bảng tick: bắt buộc, ưu tiên, loại trừ; tag không nằm ở đâu là "không quan tâm"."""

    category: Literal["restaurant", "cafe"]
    required: TagList
    preferred: TagList
    excluded: TagList
    open_now: bool = False  # chỉ quán chắc chắn mở vào giờ đến
    # Giờ dự kiến đến (giờ Việt Nam); trống nghĩa là bây giờ.
    arrive_at: Clock | None = None
    leave_at: Clock | None = None  # giờ định về; quán đóng trước giờ đó bị loại
    arrive_date: date | None = None  # trống nghĩa là lần "arrive_at" sắp tới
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


Option = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class Question(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=160)]
    options: list[Option] = Field(min_length=2, max_length=8)
    multi: bool = False  # được chọn nhiều đáp án


class Questions(BaseModel):
    """Câu hỏi làm rõ, hiện thành các nút chọn trong khung chat."""

    questions: list[Question] = Field(min_length=1, max_length=6)


class PlaceArea(BaseModel):
    """Chỗ người dùng nói tên ("hồ Gươm") và bán kính quanh đó."""

    place: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    radius_m: int = Field(1000, ge=200, le=10_000)


class Recommended(BaseModel):
    label: str
    sources: int  # số người đăng khác nhau gợi ý quán cho tiêu chí này


class ScorePart(BaseModel):
    """Một thành phần của điểm xếp hạng; điểm chung là tổng value * weight."""

    key: str
    label: str
    value: float  # 0 đến 1
    weight: float  # phần của thành phần này trong điểm, cộng lại bằng 1


class Match(BaseModel):
    place: PlaceOut
    score: float
    breakdown: list[ScorePart] = []
    because: list[str] = []  # lý do theo gu của người dùng
    matched: list[str]
    missing: list[str]
    guessed: list[str]  # tiêu chí khớp nhờ suy đoán từ tên hoặc dữ liệu OSM
    recommended: list[Recommended] = []  # tiêu chí khớp nhờ bài đăng gợi ý


class RankedResult(BaseModel):
    criteria: Criteria
    radius_m: int
    total: int
    matches: list[Match]
    notes: list[str]


class SearchRequest(BaseModel):
    area: Area
    criteria: Criteria
    device: uuid.UUID | None = None  # có khi người dùng cho ghi nhớ gu


class DeviceRequest(BaseModel):
    device: uuid.UUID  # mã ngẫu nhiên máy người dùng tự tạo


class EventRequest(DeviceRequest):
    place_id: uuid.UUID
    kind: Literal["view", "directions", "save", "hide", "rated"]
    on: bool = True  # false: gỡ ghi nhớ này
    value: int | None = Field(None, ge=1, le=5)  # số sao, chỉ cho "rated"

    @model_validator(mode="after")
    def check_value(self):
        if self.kind == "rated" and self.on and self.value is None:
            raise ValueError("Thiếu số sao")
        return self


class ProfileOut(BaseModel):
    saved: list[PlaceOut]
    hidden: list[PlaceOut]
    likes: list[str]  # đặc điểm hay gặp ở quán người dùng thích
    known: int  # số quán đang được dùng để đoán gu


class SuggestRequest(DeviceRequest):
    area: Area
    categories: list[Literal["restaurant", "cafe"]] = Field(
        default_factory=lambda: ["restaurant", "cafe"], min_length=1, max_length=2
    )


class SuggestOut(BaseModel):
    matches: list[Match]
    known: int
    community: bool  # đã có gợi ý nào nhờ người cùng gu chưa


class ChatRequest(BaseModel):
    conversation_id: uuid.UUID | None = None
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    area: Area
    criteria: Criteria | None = None  # trạng thái bảng tick hiện tại
    # Tên chỗ người dùng vừa tự ghim vị trí và chọn bán kính quanh đó.
    pinned: Annotated[str, StringConstraints(max_length=200)] | None = None
    device: uuid.UUID | None = None


LinkUrl = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=500)]
Caption = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]
LinkStatus = Literal["pending", "approved", "rejected"]


class LinkSubmit(BaseModel):
    url: LinkUrl


class MentionInput(BaseModel):
    place_id: uuid.UUID
    purposes: TagList


class LinkReview(BaseModel):
    status: Literal["approved", "rejected"]
    caption: Caption | None = None
    mentions: list[MentionInput] = Field(default_factory=list, max_length=20)


class LinkMention(MentionInput):
    place_name: str
    category: Category


class LinkOut(BaseModel):
    id: uuid.UUID
    platform: Platform
    url: str
    author: str | None
    caption: str | None
    posted_at: datetime | None
    status: LinkStatus
    submitted_by: str
    created_at: datetime
    mentions: list[LinkMention] = []


class LinkList(BaseModel):
    links: list[LinkOut]
    total: int


class AnalyzeRequest(BaseModel):
    caption: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=4000)]


class Candidate(BaseModel):
    id: uuid.UUID
    name: str
    category: Category
    address: str | None


class Suggested(BaseModel):
    name: str
    area: str | None
    category: Category
    purposes: list[str]
    candidates: list[Candidate]


ReviewStatus = Literal["pending", "approved", "rejected"]


class ReviewOut(BaseModel):
    id: uuid.UUID
    rating: int
    text: str | None
    author_name: str | None
    tags: list[str]
    photos: list[str]
    verified: bool
    created_at: datetime


class AdminReview(ReviewOut):
    place_id: uuid.UUID
    place_name: str
    status: ReviewStatus


class AdminReviewList(BaseModel):
    reviews: list[AdminReview]
    total: int


class ReviewDecision(BaseModel):
    status: Literal["approved", "rejected"]


class RouteRequest(BaseModel):
    start: LatLng
    end: LatLng
    mode: Literal["motorbike", "walk", "car"] = "motorbike"


class RouteStep(BaseModel):
    text: str
    distance_m: int
    at: tuple[float, float]  # [kinh độ, vĩ độ]


class RouteOut(BaseModel):
    distance_m: int
    duration_s: int
    points: list[tuple[float, float]]
    steps: list[RouteStep]
