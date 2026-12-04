"""Bảng xếp hạng theo mức quan tâm và quán được vinh danh theo đánh giá.

Bảng xếp hạng và vinh danh là hai chuyện: bảng đếm cả lượt xem, còn vinh danh chỉ dựa trên đánh
giá tốt đã duyệt của nhiều người khác nhau.
"""

from datetime import UTC, datetime, timedelta
from typing import Literal

from geoalchemy2 import Geography
from sqlalchemy import cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Interaction, Place, PlaceCount, Review
from app.routers.places import columns, to_out
from app.schemas import Area, BestEntry, TopEntry
from app.services.opening_hours import VN_TZ, week_minute

Group = Literal["cafe", "quan_an", "nha_hang", "photobooth"]
# all: tính từ trước tới nay (lượt lưu chỉ còn trong thời gian máy chủ giữ, xem routers/me.py).
Period = Literal["week", "month", "all"]
PERIODS: dict[str, int | None] = {"week": 7, "month": 30, "all": None}
SIZE = 20
# Một lượt xem 1 điểm; hỏi đường, lưu, đánh giá từ 4 sao là quan tâm thật hơn.
WEIGHTS = {"views": 1, "directions": 2, "saves": 3, "good_reviews": 4}
# Dữ liệu không tách nhà hàng với quán ăn, nên chia theo tên quán.
RESTAURANT_NAME = or_(
    func.unaccent(Place.name).ilike("%nha hang%"), Place.name.ilike("%restaurant%")
)
GROUPS = {
    "cafe": [Place.category == "cafe"],
    "quan_an": [Place.category == "restaurant", ~RESTAURANT_NAME],
    "nha_hang": [Place.category == "restaurant", RESTAURANT_NAME],
    "photobooth": [Place.category == "photobooth"],
}
# Vòng tròn gần đúng của ba quận đã có dữ liệu, khớp với DISTRICTS bên web (lib/explore.ts).
DISTRICTS: dict[str, tuple[str, Area]] = {
    "cau_giay": ("Cầu Giấy", Area(lat=21.034, lng=105.79, radius_m=2500)),
    "dong_da": ("Đống Đa", Area(lat=21.016, lng=105.825, radius_m=2200)),
    "hoan_kiem": ("Hoàn Kiếm", Area(lat=21.029, lng=105.852, radius_m=1700)),
}

# Vinh danh: đủ nhiều người khác nhau chấm từ 4 sao, và trung bình cả kỳ cũng từ 4.
BEST_DAYS = 30
MIN_GOOD = 3
GOOD = 4
BEST_PER_CATEGORY = 3
BEST_CATEGORIES = ("cafe", "restaurant", "photobooth")


def _within(area: Area):
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(area.lng, area.lat), 4326), Geography)
    return func.ST_DWithin(Place.geom, origin, area.radius_m)


async def ranking(
    session: AsyncSession,
    group: str,
    days: int | None,
    area: Area | None = None,
    limit: int = SIZE,
) -> list[TopEntry]:
    since = datetime.now(UTC) - timedelta(days=days) if days else datetime(2000, 1, 1, tzinfo=UTC)
    counts = (
        select(
            PlaceCount.place_id,
            func.sum(PlaceCount.views).label("views"),
            func.sum(PlaceCount.directions).label("directions"),
        )
        # Lượt đếm gộp theo ngày: "7 ngày" là hôm nay và 6 ngày trước.
        .where(PlaceCount.day > since.astimezone(VN_TZ).date())
        .group_by(PlaceCount.place_id)
        .subquery()
    )
    # Đếm theo mạng: một người tạo nhiều mã máy vẫn chỉ là một lượt lưu.
    saves = (
        select(Interaction.place_id, func.count(Interaction.net_hash.distinct()).label("saves"))
        .where(Interaction.kind == "save", Interaction.updated_at >= since)
        .group_by(Interaction.place_id)
        .subquery()
    )
    good = (
        select(Review.place_id, func.count().label("good_reviews"))
        .where(Review.status == "approved", Review.rating >= GOOD, Review.created_at >= since)
        .group_by(Review.place_id)
        .subquery()
    )
    parts = {
        "views": func.coalesce(counts.c.views, 0),
        "directions": func.coalesce(counts.c.directions, 0),
        "saves": func.coalesce(saves.c.saves, 0),
        "good_reviews": func.coalesce(good.c.good_reviews, 0),
    }
    score = sum(WEIGHTS[name] * value for name, value in parts.items())
    where = [Place.status == "open", score > 0, *GROUPS[group]]
    if area:
        where.append(_within(area))
    rows = await session.execute(
        select(
            *columns(week_minute()),
            score.label("score"),
            *(value.label(name) for name, value in parts.items()),
        )
        .outerjoin(counts, counts.c.place_id == Place.id)
        .outerjoin(saves, saves.c.place_id == Place.id)
        .outerjoin(good, good.c.place_id == Place.id)
        .where(*where)
        .order_by(score.desc(), parts["good_reviews"].desc(), Place.name)
        .limit(limit)
    )
    return [
        TopEntry(
            place=to_out(row),
            score=int(row.score),
            **{name: int(getattr(row, name)) for name in parts},
        )
        for row in rows
    ]


async def honored(session: AsyncSession, area: Area | None = None) -> list[BestEntry]:
    """Mỗi loại tối đa 3 quán đang được nhiều người chấm cao trong 30 ngày."""
    since = datetime.now(UTC) - timedelta(days=BEST_DAYS)
    # Mỗi người chỉ có một đánh giá cho một quán (reviews_once_idx), nên đếm dòng là đếm người.
    good = func.count().filter(Review.rating >= GOOD)
    reviews = func.count()
    average = func.avg(Review.rating)
    recent = (
        select(
            Review.place_id,
            good.label("good"),
            reviews.label("reviews"),
            average.label("average"),
        )
        .where(Review.status == "approved", Review.created_at >= since)
        .group_by(Review.place_id)
        .having(good >= MIN_GOOD, average >= GOOD)
        .subquery()
    )
    where = [Place.status == "open", Place.category.in_(BEST_CATEGORIES)]
    if area:
        where.append(_within(area))
    rows = await session.execute(
        select(*columns(week_minute()), recent.c.good, recent.c.reviews, recent.c.average)
        .join(recent, recent.c.place_id == Place.id)
        .where(*where)
        .order_by(recent.c.good.desc(), recent.c.average.desc(), Place.name)
    )
    taken: dict[str, int] = {}
    entries = []
    for row in rows:
        category = row.Place.category
        if taken.get(category, 0) >= BEST_PER_CATEGORY:
            continue
        taken[category] = taken.get(category, 0) + 1
        entries.append(
            BestEntry(
                place=to_out(row),
                good=row.good,
                reviews=row.reviews,
                average=round(float(row.average), 1),
            )
        )
    return entries
