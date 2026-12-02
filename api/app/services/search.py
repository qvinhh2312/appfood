"""Tìm theo tiêu chí trong vùng ghim. Dùng chung cho bảng tick và agent."""

from geoalchemy2 import Geography
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place
from app.routers.places import MIN_RADIUS_M, columns, name_matches, to_out
from app.schemas import Area, Criteria, Match, RankedResult
from app.services import ranking
from app.services.opening_hours import arrival_minute

TOP = 5


async def search_by_criteria(
    session: AsyncSession, area: Area, criteria: Criteria, limit: int = TOP
) -> RankedResult:
    radius = area.radius_m
    if criteria.radius_m:  # chỉ được thu hẹp trong vùng ghim
        radius = max(MIN_RADIUS_M, min(radius, criteria.radius_m))
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(area.lng, area.lat), 4326), Geography)
    distance = func.ST_Distance(Place.geom, origin)
    where = [
        Place.status == "open",
        Place.category == criteria.category,
        func.ST_DWithin(Place.geom, origin, radius),
    ]
    if criteria.name_query:
        where.append(name_matches(criteria.name_query))
    rows = await session.execute(
        select(*columns(arrival_minute(criteria.arrive_at)), distance.label("distance")).where(
            *where
        )
    )

    required = ranking.group_criteria(criteria.category, criteria.required)
    preferred = ranking.group_criteria(criteria.category, criteria.preferred)
    excluded = set(criteria.excluded)
    ranked: list[Match] = []
    unknown_hours = missing_required = closed = 0
    for row in rows:
        place = row.Place
        tags = ranking.tag_confidence(
            place.category, place.name, place.sub_tags, list(row.tags or [])
        )
        if excluded & tags.keys():
            continue
        if any(not ranking.best(c, tags) for c in required):
            missing_required += 1
            continue
        if row.is_open is False:  # chắc chắn đóng vào giờ đến thì loại cứng (mục 14)
            closed += 1
            continue
        if criteria.open_now and row.is_open is None:
            unknown_hours += 1
            continue
        wanted = required + preferred
        matched = [c for c in wanted if ranking.best(c, tags)]
        components = {
            "trust": ranking.trust(place.verified_at, place.open_minutes is not None),
            "near": max(0.0, 1 - row.distance / radius),
        }
        if preferred:
            components["match"] = sum(ranking.best(c, tags) for c in preferred) / len(preferred)
        ranked.append(
            Match(
                place=to_out(row, row.distance),
                score=round(ranking.score(components), 4),
                matched=[c.label for c in matched],
                missing=[c.label for c in wanted if c not in matched],
                guessed=[
                    c.label for c in matched if ranking.best(c, tags) < ranking.MANUAL_CONFIDENCE
                ],
            )
        )
    ranked.sort(key=lambda m: (-m.score, m.place.distance_m, str(m.place.id)))

    notes = []
    if closed:
        when = f"lúc {criteria.arrive_at}" if criteria.arrive_at else "lúc này"
        notes.append(f"Đã loại {closed} quán đóng cửa {when}.")
    if unknown_hours:
        notes.append(f"{unknown_hours} quán bị ẩn vì chưa rõ giờ mở cửa.")
    if missing_required:
        notes.append(
            f"{missing_required} quán chưa có dữ liệu đạt tiêu chí bắt buộc "
            "(có thể chỉ vì chưa được gắn tag)."
        )
    if len(ranked) < limit:
        notes.append("Ít kết quả: thử mở rộng bán kính hoặc chuyển tiêu chí sang ưu tiên.")
    return RankedResult(
        criteria=criteria, radius_m=radius, total=len(ranked), matches=ranked[:limit], notes=notes
    )
