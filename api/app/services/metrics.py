"""Chỉ tiêu dừng pilot (docs/ke-hoach.md), tính thẳng từ database. Tài khoản đội khảo sát không
được tính; khách chưa đăng nhập của đội thì không nhận ra được."""

from datetime import UTC, datetime, timedelta

from geoalchemy2 import Geometry
from sqlalchemy import cast, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.areas import AREAS
from app.config import settings
from app.models import Follow, Place, PlaceList, Review, SearchEvent, SearchSession, User
from app.schemas import Metric

PILOT_AREA = "cau-giay"
ENOUGH_REVIEWS = 5
TARGET_PLACES = 60  # hạ từ 200 (13/12/2026), xem docs/ke-hoach.md
LOOKED = ("open", "directions", "save")  # Search Success: xem chi tiết, lưu hoặc chỉ đường
WEEK_FOUR = (timedelta(days=21), timedelta(days=28))


def _percent(part: int, whole: int) -> float | None:
    return round(100 * part / whole, 1) if whole else None


async def pilot(session: AsyncSession, days: int) -> list[Metric]:
    now = datetime.now(UTC)
    begun = settings.pilot_start  # lượt thử trước ngày này không tính
    since = max(now - timedelta(days=days), begun) if begun else now - timedelta(days=days)
    team = select(User.device_hash).where(User.team)
    outsider = SearchSession.actor.is_(None) | SearchSession.actor.not_in(team)
    recent = [SearchSession.created_at >= since, outsider]
    looked = exists().where(
        SearchEvent.session_id == SearchSession.id, SearchEvent.kind.in_(LOOKED)
    )
    total, useful, empty = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(looked),
                func.count().filter(SearchSession.results == 0),
            ).where(*recent)
        )
    ).one()
    timed, p95 = (
        await session.execute(
            select(
                func.count(),
                func.percentile_cont(0.95).within_group(SearchSession.took_ms),
            ).where(*recent, SearchSession.took_ms.is_not(None), SearchSession.source != "chat")
        )
    ).one()

    south, west, north, east = AREAS[PILOT_AREA]
    inside = func.ST_Intersects(
        cast(Place.geom, Geometry), func.ST_MakeEnvelope(west, south, east, north, 4326)
    )
    per_place = (
        select(func.count().label("n"))
        .select_from(Review)
        .join(Place, Place.id == Review.place_id)
        .join(User, User.id == Review.user_id)
        .where(
            Review.status == "approved",
            ~User.team,
            inside,
            *([Review.created_at >= begun] if begun else []),
        )
        .group_by(Review.place_id)
        .subquery()
    )
    reviewed, full, reviews = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(per_place.c.n >= ENOUGH_REVIEWS),
                func.coalesce(func.sum(per_place.c.n), 0),
            ).select_from(per_place)
        )
    ).one()

    first = (
        select(SearchSession.actor, func.min(SearchSession.created_at).label("at"))
        .where(
            SearchSession.actor.is_not(None),
            outsider,
            *([SearchSession.created_at >= begun] if begun else []),
        )
        .group_by(SearchSession.actor)
        .subquery()
    )
    back = exists().where(
        SearchSession.actor == first.c.actor,
        SearchSession.created_at >= first.c.at + WEEK_FOUR[0],
        SearchSession.created_at < first.c.at + WEEK_FOUR[1],
    )
    due, returned = (
        await session.execute(
            select(func.count(), func.count().filter(back))
            .select_from(first)
            .where(first.c.at <= now - WEEK_FOUR[1])
        )
    ).one()

    follows = exists().where(Follow.follower_id == User.id)
    shares = exists().where(PlaceList.user_id == User.id, PlaceList.share_token.is_not(None))
    accounts, social = (
        await session.execute(
            select(func.count(), func.count().filter(follows | shares)).where(~User.team)
        )
    ).one()

    window = f"{days} ngày qua" if not begun else f"từ {begun:%d/%m/%Y}, tối đa {days} ngày qua"
    return [
        Metric(
            key="places",
            label=f"Quán ở Cầu Giấy có ít nhất {ENOUGH_REVIEWS} đánh giá thật đã duyệt",
            value=full,
            unit="quán",
            target=TARGET_PLACES,
            required=True,
            detail=f"{reviews} đánh giá trải trên {reviewed} quán, không tính đội khảo sát",
        ),
        Metric(
            key="success",
            label="Lượt tìm dẫn tới xem quán, lưu hoặc chỉ đường",
            value=_percent(useful, total),
            unit="%",
            target=60,
            required=True,
            detail=f"{useful} trên {total} lượt, {window}",
        ),
        Metric(
            key="p95",
            label="95% lượt tìm trả lời trong",
            value=None if p95 is None else round(p95),
            unit="ms",
            target=2000,
            at_most=True,
            required=True,
            detail=f"{timed} lượt từ ô tìm và bảng tick, đo ở máy chủ, {window}",
        ),
        Metric(
            key="empty",
            label="Lượt tìm không có kết quả",
            value=_percent(empty, total),
            unit="%",
            target=10,
            at_most=True,
            required=True,
            detail=f"{empty} trên {total} lượt, {window}",
        ),
        Metric(
            key="return",
            label="Người quay lại tìm ở tuần thứ 4",
            value=_percent(returned, due),
            unit="%",
            target=20,
            required=False,
            detail=f"{returned} trên {due} người đã đủ 4 tuần; chỉ đếm người đăng nhập hoặc cho "
            "ghi nhớ gu",
        ),
        Metric(
            key="social",
            label="Tài khoản có danh sách đang chia sẻ hoặc theo dõi ít nhất một người",
            value=_percent(social, accounts),
            unit="%",
            target=15,
            required=False,
            detail=f"{social} trên {accounts} tài khoản",
        ),
    ]
