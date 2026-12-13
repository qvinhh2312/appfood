import re
import uuid
from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.people import AGE_GROUPS, GENDERS, LIKES, MIN_ACCOUNT_AGE, age_of
from app.tags import allowed_tags


class Category(StrEnum):
    restaurant = "restaurant"
    cafe = "cafe"
    fuel = "fuel"
    pharmacy = "pharmacy"
    convenience = "convenience"
    photobooth = "photobooth"
    hospital = "hospital"


Platform = Literal["tiktok", "facebook", "web"]


class MentionOut(BaseModel):
    """Một bài đăng đã duyệt có gợi ý quán này."""

    platform: Platform
    url: str
    author: str | None
    purposes: list[str]  # khoá trong GET /tags
    posted_at: datetime


# Người kiểm biết bằng cách nào: tận mắt, hỏi nhân viên, biển hiệu menu, gọi hoặc trang quán.
VerifySource = Literal["seen", "asked", "sign", "remote"]


class PlaceOut(BaseModel):
    id: uuid.UUID
    name: str
    category: Category
    sub_tags: list[str]
    tags: list[str]  # khoá trong GET /tags
    lat: float
    lng: float
    address: str | None
    ward: str | None = None  # phường theo OpenStreetMap
    distance_m: int | None = None
    is_open: bool | None  # None = chưa rõ giờ mở cửa
    opening_hours: str | None
    trust_score: float | None
    source: str
    origin: str | None = None  # bộ dữ liệu gốc trong Overture, cách nhau dấu phẩy
    source_date: date | None = None  # ngày bộ gốc ghi bản ghi này
    source_count: int | None = None  # số nguồn cùng ghi; không phải người đã kiểm
    data_updated_at: datetime  # ngày app lấy về hoặc người quản trị sửa
    verified_at: datetime | None = None  # lần gần nhất người quản trị kiểm quán này
    verify_source: VerifySource | None = None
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


class StartPoint(LatLng):
    """Chỗ người dùng gõ làm điểm đi, để đo khoảng cách."""

    label: str
    approximate: bool  # chỉ biết tới đường hoặc khu, chưa tới số nhà


class ReverseResult(BaseModel):
    address: str | None


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Text500 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Status = Literal["open", "closed_temp", "closed_perm"]


class AutoCheck(BaseModel):
    key: str  # ton_tai | vi_tri | ten | loai | bao_sai | trung
    level: Literal["ok", "warn", "fail", "info"]
    text: str


class AdminPlace(PlaceOut):
    status: Status
    edited_fields: list[str]
    # Máy tự kiểm (app/jobs/auto_verify.py); không phải người đã kiểm.
    auto_status: Literal["ok", "review", "conflict"] | None = None
    auto_score: int | None = None
    auto_checks: list[AutoCheck] = []
    auto_checked_at: datetime | None = None


class AdminList(BaseModel):
    places: list[AdminPlace]
    total: int


class Progress(BaseModel):
    area: str
    total: int  # quán ăn và cafe đang hoạt động
    verified: int
    with_hours: int
    with_tags: int
    auto_ok: int = 0  # máy thấy khớp, người chưa kiểm
    auto_conflict: int = 0  # máy thấy sai rõ, người chưa kiểm


class PlaceUpdate(BaseModel):
    """Chỉ trường có gửi lên mới đổi. Chuỗi rỗng nghĩa là xoá (trở về "không rõ")."""

    name: Name | None = None
    category: Category | None = None
    address: Text500 | None = None
    opening_hours: Text500 | None = None
    location: LatLng | None = None
    status: Status | None = None
    tags: list[str] | None = Field(None, max_length=100)
    verify_source: VerifySource | None = None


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


# Đáp án kiểu "sao cũng được": giao diện đã có "Bỏ qua câu này" và "Gợi ý luôn".
ANY_ANSWER = re.compile(
    r"\b(ai|nào|sao|gì|đâu)\b[\w ]{0,12}?\b(cũng|đều) (được|ok|oke|ổn)\b"
    r"|không quan trọng|không yêu cầu|^(tuỳ|tùy)\b",
    re.IGNORECASE,
)


class Question(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=160)]
    options: list[Option] = Field(min_length=2, max_length=8)
    multi: bool = False  # được chọn nhiều đáp án

    @model_validator(mode="after")
    def only_real_choices(self):
        kept = [o for o in self.options if not ANY_ANSWER.search(o)]
        if len(kept) >= 2:  # còn một lựa chọn thì giữ nguyên, câu hỏi cần ít nhất hai nút
            self.options = kept
        return self


class Questions(BaseModel):
    """Câu hỏi làm rõ, hiện thành các nút chọn trong khung chat."""

    questions: list[Question] = Field(min_length=1, max_length=6)


class PlaceArea(BaseModel):
    """Chỗ người dùng nói tên ("hồ Gươm") và bán kính quanh đó."""

    place: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    radius_m: int = Field(1000, ge=200, le=10_000)


class ServiceAsk(BaseModel):
    """Trợ lý nhờ giao diện tìm nơi cần gấp quanh người dùng."""

    kind: Literal["fuel", "pharmacy", "convenience", "hospital", "photobooth", "health"]


class BranchAsk(BaseModel):
    """Trợ lý nhờ giao diện liệt kê các cơ sở của một quán để chỉ đường."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]


class TopAsk(BaseModel):
    """Trợ lý xin bảng xếp hạng."""

    group: Literal["cafe", "quan_an", "nha_hang", "photobooth"]
    period: Literal["week", "month", "all"] = "month"
    scope: Literal[
        "dang_xem",
        "ha_noi",
        "cau_giay",
        "dong_da",
        "hoan_kiem",
        "ba_dinh",
        "hai_ba_trung",
        "tay_ho",
        "thanh_xuan",
        "long_bien",
        "gia_lam",
    ] = "dang_xem"


class Recommended(BaseModel):
    label: str
    sources: int  # số người đăng khác nhau gợi ý quán cho tiêu chí này


class ScorePart(BaseModel):
    """Một thành phần của điểm xếp hạng; điểm chung là tổng value * weight."""

    key: str
    label: str
    value: float  # 0 đến 1
    weight: float  # phần của thành phần này trong điểm, cộng lại bằng 1


class Peers(BaseModel):
    """Đánh giá của những người tick đặc điểm giống điều người tìm đã tick."""

    count: int
    good: int  # trong đó chấm từ 4 sao
    percent: int | None  # chưa đủ người thì không tính phần trăm
    tags: list[str]  # đặc điểm trùng, bằng chữ


class CriterionScore(BaseModel):
    label: str
    score: float  # S_a, thang 5, đã kéo về trung bình
    importance: float  # k_a
    reviews: int  # số đánh giá nói về tiêu chí này


class Quality(BaseModel):
    score: float  # thang 5
    reviews: int
    prior_count: float  # C
    mean: float  # m
    parts: list[CriterionScore]


class Match(BaseModel):
    place: PlaceOut
    score: float
    breakdown: list[ScorePart] = []
    because: list[str] = []  # lý do theo gu của người dùng
    peers: Peers | None = None  # None khi người tìm chưa tick đặc điểm nào
    matched: list[str]
    missing: list[str]
    guessed: list[str]  # tiêu chí khớp nhờ suy đoán từ tên hoặc dữ liệu OSM
    recommended: list[Recommended] = []  # tiêu chí khớp nhờ bài đăng gợi ý
    quality: Quality | None = None  # None khi quán chưa có đánh giá nào


class RankedResult(BaseModel):
    search_id: uuid.UUID | None = None  # gửi kèm khi người dùng chạm vào một kết quả
    criteria: Criteria
    radius_m: int
    total: int
    matches: list[Match]
    notes: list[str]


class SearchRequest(BaseModel):
    area: Area
    criteria: Criteria
    device: uuid.UUID | None = None  # có khi người dùng cho ghi nhớ gu
    personal: bool = True  # false: không xếp theo gu, chỉ bỏ quán đã bấm không thích


class TextSearchRequest(BaseModel):
    area: Area
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    category: list[Category] = Field(default_factory=list, max_length=10)
    open_now: bool = False
    limit: int = Field(100, ge=1, le=200)
    device: uuid.UUID | None = None
    personal: bool = True
    # Lượt gõ dở ngay trước: bỏ khỏi số đo nếu người dùng chưa chạm gì vào nó.
    replaces: uuid.UUID | None = None
    # Tìm theo tên mà người dùng chưa chọn vùng: lấy mọi quán khớp trong thành phố, gần trước.
    # Họ khoanh bán kính sau khi đã thấy danh sách.
    city_wide: bool = False


class Center(BaseModel):
    label: str
    lat: float
    lng: float


ListName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class ListCreate(BaseModel):
    name: ListName


class ListUpdate(BaseModel):
    name: ListName | None = None
    shared: bool | None = None  # true: có link; false: link cũ chết


class ListEntry(BaseModel):
    place_id: uuid.UUID


class ListOut(BaseModel):
    id: uuid.UUID
    name: str
    count: int
    share: str | None  # mã trong link; trống là đang riêng tư
    has: bool = False  # quán đang hỏi đã nằm trong danh sách


class ListDetail(ListOut):
    places: list[PlaceOut]
    added: dict[uuid.UUID, datetime] = {}  # lúc cho từng quán vào; chỉ chủ danh sách nhận


class SharedList(BaseModel):
    """Người nhận link thấy chừng này, không cần đăng nhập."""

    name: str
    owner: str
    person_id: uuid.UUID | None  # chỉ khi chủ danh sách để hồ sơ công khai
    mine: bool
    places: list[PlaceOut]


class SearchHit(BaseModel):
    place_id: uuid.UUID
    kind: Literal["open", "directions", "save", "share", "dismiss"]


class Metric(BaseModel):
    key: str
    label: str
    value: float | None  # None: chưa đủ dữ liệu để tính
    unit: str  # "%", "ms", "quán"
    target: float
    at_most: bool = False  # đạt khi không vượt ngưỡng
    required: bool  # chỉ tiêu bắt buộc để dừng pilot
    detail: str


class DataCheckPlace(BaseModel):
    id: uuid.UUID
    name: str
    address: str | None
    detail: str | None


class DataCheck(BaseModel):
    key: str
    label: str
    count: int
    places: list[DataCheckPlace]  # tối đa 50, mới sửa đứng trước


class DataReport(BaseModel):
    total: int  # quán ăn, cafe, photobooth đang mở trong khu vực
    missing: dict[str, int]
    checks: list[DataCheck]


class TextSearchResult(SearchResult):
    search_id: uuid.UUID | None = None
    understood: list[str]  # máy hiểu câu gõ thành những gì
    category: Category | None = None  # loại quán đọc được trong câu
    notes: list[str]
    center: Center | None = None  # có khi câu gõ nói một chỗ khác với vùng đang xem
    why: dict[str, str] = {}  # theo id: vì sao quán khớp tiêu chí


class DeviceRequest(BaseModel):
    device: uuid.UUID  # mã ngẫu nhiên máy người dùng tự tạo


class ForgetRequest(DeviceRequest):
    # true: chỉ xoá dấu vết (mở xem, chỉ đường, chấm sao, lượt tìm); giữ quán đánh dấu và ghi chú.
    history_only: bool = False


class EventRequest(DeviceRequest):
    place_id: uuid.UUID
    kind: Literal["view", "directions", "save", "hide", "rated"]  # save: thích
    on: bool = True  # false: gỡ ghi nhớ này
    value: int | None = Field(None, ge=1, le=5)  # số sao, chỉ cho "rated"

    @model_validator(mode="after")
    def check_value(self):
        if self.kind == "rated" and self.on and self.value is None:
            raise ValueError("Thiếu số sao")
        return self


class NoteRequest(DeviceRequest):
    place_id: uuid.UUID
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]  # rỗng là xoá


class ProfileOut(BaseModel):
    saved: list[PlaceOut]
    noted: list[PlaceOut] = []  # có ghi chú mà chưa lưu
    notes: dict[uuid.UUID, str] = {}
    hidden: list[PlaceOut]
    saved_at: dict[uuid.UUID, datetime] = {}  # lúc bấm thích từng quán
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


Gender = Literal["nam", "nu", "khac"]
Likes = Annotated[list[str], Field(default_factory=list, max_length=len(LIKES))]
Note200 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
assert set(GENDERS) == set(Gender.__args__)


def _known_likes(likes: list[str]) -> list[str]:
    unknown = set(likes) - LIKES.keys()
    if unknown:
        raise ValueError(f"Không có sở thích: {', '.join(sorted(unknown))}")
    return sorted(set(likes), key=list(LIKES).index)


Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]


class Prefs(BaseModel):
    """Nhu cầu riêng, tất cả không bắt buộc."""

    budget: Literal["duoi_50", "50_100", "100_200", "200_500", "tren_500"] | None = None
    vehicle: Literal["di_bo", "xe_may", "o_to", "cong_cong"] | None = None
    company: list[Literal["mot_minh", "nguoi_yeu", "ban_be", "gia_dinh", "dong_nghiep"]] = Field(
        default_factory=list, max_length=5
    )
    dishes: Short | None = None
    avoid: Short | None = None
    # false: không xếp theo gu và không kể gì về người hỏi cho trợ lý.
    personal: bool = True


class About(BaseModel):
    """Khách tự kể về mình để trợ lý gợi ý sát hơn. Máy chủ không lưu thành hồ sơ."""

    age: Literal["15_17", "18_22", "23_29", "30_up"] | None = None
    gender: Gender | None = None
    likes: Likes
    note: Note200 | None = None
    prefs: Prefs = Field(default_factory=Prefs)

    @model_validator(mode="after")
    def check_likes(self):
        self.likes = _known_likes(self.likes)
        return self


assert set(AGE_GROUPS) == {"15_17", "18_22", "23_29", "30_up"}
Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    ),
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


class ProfileInput(BaseModel):
    name: DisplayName
    birth_year: int = Field(ge=1900, le=2100)
    gender: Gender | None = None  # None: không muốn nói
    likes: Likes
    note: Note200 | None = None
    prefs: Prefs = Field(default_factory=Prefs)

    @model_validator(mode="after")
    def check(self):
        if age_of(self.birth_year) < MIN_ACCOUNT_AGE:
            raise ValueError(
                f"Tài khoản dành cho người từ {MIN_ACCOUNT_AGE} tuổi. Bạn vẫn dùng app không cần "
                "tài khoản nhé."
            )
        self.likes = _known_likes(self.likes)
        self.note = self.note or None
        return self


class RegisterRequest(ProfileInput):
    email: Email
    password: Password
    # Mã máy của khách: gửi lên nếu muốn chuyển quán đã lưu vào tài khoản mới.
    device: uuid.UUID | None = None


Credential = Annotated[str, StringConstraints(min_length=20, max_length=4096)]


class LoginRequest(BaseModel):
    email: Email
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class PasswordChange(BaseModel):
    current: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    new: Password


class PasswordConfirm(BaseModel):
    """Xác nhận chính chủ: mật khẩu, hoặc đăng nhập Google lại nếu tài khoản không có mật khẩu."""

    password: Annotated[str, StringConstraints(min_length=1, max_length=128)] | None = None
    credential: Credential | None = None


class GoogleSignIn(BaseModel):
    credential: Credential  # ID token Google đưa cho trình duyệt
    birth_year: int | None = Field(None, ge=1900, le=2100)  # chỉ cần khi tạo tài khoản
    device: uuid.UUID | None = None


class AccountOut(BaseModel):
    id: uuid.UUID
    public: bool = False
    email: str
    name: str
    birth_year: int
    gender: Gender | None
    likes: list[str]
    note: str | None
    prefs: Prefs
    has_password: bool
    device: uuid.UUID  # dùng cho /me/*: quán đã lưu, ghi chú
    created_at: datetime


class SignedIn(BaseModel):
    token: str
    account: AccountOut


class ConversationItem(BaseModel):
    id: uuid.UUID
    title: str
    updated_at: datetime


class ConversationDetail(ConversationItem):
    items: list[dict]
    resumable: bool  # False: trợ lý đã đổi hoặc cuộc quá dài, hỏi tiếp sẽ mở cuộc mới


class ChatRequest(BaseModel):
    conversation_id: uuid.UUID | None = None
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    area: Area
    criteria: Criteria | None = None  # trạng thái bảng tick hiện tại
    # Tên chỗ người dùng vừa tự ghim vị trí và chọn bán kính quanh đó.
    pinned: Annotated[str, StringConstraints(max_length=200)] | None = None
    device: uuid.UUID | None = None
    personal: bool = True
    # Tin này là câu trả lời cho các câu vừa hỏi; partial: mới trả lời một phần.
    answering: bool = False
    partial: bool = False
    about: About | None = None  # khách tự kể; người đã đăng nhập thì lấy từ hồ sơ
    # Những nơi thẻ trong chat vừa bày (giao diện tự tìm, trợ lý chưa thấy).
    shown: list[uuid.UUID] = Field(default_factory=list, max_length=8)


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
    rating: float
    text: str | None
    author_name: str | None
    tags: list[str]
    photos: list[str]
    verified: bool
    created_at: datetime
    author_id: uuid.UUID | None = None  # chỉ có khi người viết để hồ sơ công khai
    criteria: dict[str, bool] = {}  # mã tiêu chí: True là Tốt
    team: bool = False  # của đội khảo sát
    updated_at: datetime | None = None
    mine: bool = False  # do chính người đang xem viết
    helpful: int = 0  # số người thấy hữu ích
    helped: bool = False  # người đang xem đã bấm hữu ích


class MyReview(ReviewOut):
    status: ReviewStatus


class AdminReview(ReviewOut):
    place_id: uuid.UUID
    place_name: str
    status: ReviewStatus
    signals: list[str] = []  # điều người duyệt nên để mắt tới


class AdminReviewList(BaseModel):
    reviews: list[AdminReview]
    total: int


class ReviewDecision(BaseModel):
    status: Literal["approved", "rejected"]
    # updated_at của bản người duyệt đã đọc: người viết sửa giữa chừng thì phải đọc lại.
    updated_at: datetime | None = None


ReportKind = Literal["place", "review", "person"]


class ReportRequest(BaseModel):
    reason: str = Field(max_length=24)  # mã trong GET /report-reasons
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class ReportedItem(BaseModel):
    """Mọi báo cáo đang mở về một đối tượng."""

    kind: ReportKind
    target_id: uuid.UUID
    people: int  # số mạng khác nhau đã báo
    since: datetime
    reasons: dict[str, int]  # lý do bằng chữ: số lượt
    notes: list[str]
    title: str  # tên quán, tên người viết, hoặc tên người dùng
    place_name: str | None = None
    detail: str | None = None
    rating: float | None = None
    photos: list[str] = []
    state: str = ""  # trạng thái hiện tại của đối tượng


class ReportList(BaseModel):
    items: list[ReportedItem]
    total: int


class ReportDecision(BaseModel):
    kind: ReportKind
    target_id: uuid.UUID
    status: Literal["done", "dismissed"]
    action: Literal["close_temp", "close_perm", "remove_review", "make_private"] | None = None


class AdminActionOut(BaseModel):
    action: str
    target_id: uuid.UUID | None
    detail: dict | None
    at: datetime


class TeamMember(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    team: bool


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


class Hit(BaseModel):
    kind: Literal["view", "directions"]


class TopEntry(BaseModel):
    place: PlaceOut
    score: int
    views: int
    directions: int
    good_reviews: int


class TopOut(BaseModel):
    days: int | None  # None: tính từ trước tới nay
    min_score: int  # dưới mức này chưa lên bảng
    entries: list[TopEntry]


class BestEntry(BaseModel):
    place: PlaceOut
    good: int  # số người chấm từ 4 sao
    reviews: int
    average: float


class BestOut(BaseModel):
    days: int
    min_good: int
    entries: list[BestEntry]


class Publicity(BaseModel):
    public: bool


class PersonRef(BaseModel):
    id: uuid.UUID
    name: str


class TasteMatch(BaseModel):
    percent: int  # 0 tới 100, xem services/taste.py
    shared: int  # số quán cả hai cùng đánh giá


class PersonCard(PersonRef):
    reviews: int
    shared: int  # số quán cả hai cùng đánh giá
    following: bool
    taste: TasteMatch | None = None  # chỉ khi đủ số quán cùng đánh giá


class Activity(BaseModel):
    person: PersonRef
    place_id: uuid.UUID
    place_name: str
    category: Category
    rating: float | None
    text: str | None
    photos: list[str]
    at: datetime


class PersonProfile(PersonRef):
    me: bool
    public: bool
    following: bool
    followers: int
    follows: int
    review_count: int
    histogram: list[int]  # số đánh giá ở 0,5 tới 5 sao
    favourites: list[PlaceOut]
    reviews: list[Activity]
    taste: TasteMatch | None = None  # giữa người đang xem và hồ sơ này


class FollowedPlace(BaseModel):
    place: PlaceOut
    who: PersonRef


class Choice(BaseModel):
    key: str
    label: str


class CriterionOut(BaseModel):
    code: str
    group: str
    label: str
    hint: str
    tag: str | None = None  # đặc điểm tương đương trong GET /tags


class CriteriaSet(BaseModel):
    category: str
    version: int
    choices: list[Choice]
    criteria: list[CriterionOut]


class CriterionShare(BaseModel):
    code: str
    group: str
    label: str
    good: int
    bad: int
    share: float  # tỷ lệ khen, có tính độ mới và độ tin của đánh giá


class PaidBand(BaseModel):
    key: str
    label: str
    count: int


class PlaceProfile(BaseModel):
    reviews: int
    stars: list[int] = []  # số đánh giá đã duyệt theo 1 tới 5 sao (nửa sao tính lên)
    criteria: list[CriterionShare]
    paid: list[PaidBand]


class CompareRequest(BaseModel):
    place_ids: list[uuid.UUID] = Field(min_length=2, max_length=3)

    @model_validator(mode="after")
    def distinct(self):
        if len(set(self.place_ids)) < len(self.place_ids):
            raise ValueError("Mỗi quán chỉ chọn một lần")
        return self


class CompareItem(BaseModel):
    place: PlaceOut
    profile: PlaceProfile


class CriterionRef(BaseModel):
    code: str
    group: str
    label: str


class CompareResult(BaseModel):
    places: list[CompareItem]
    criteria: list[CriterionRef]  # tiêu chí có ít nhất một quán được chấm, theo thứ tự form
