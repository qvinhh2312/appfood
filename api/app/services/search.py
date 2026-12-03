"""Tìm theo tiêu chí trong vùng ghim. Dùng chung cho bảng tick và agent."""

from geoalchemy2 import Geography
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place
from app.routers.places import MIN_RADIUS_M, columns, name_matches, to_out
from app.schemas import Area, Criteria, Match, RankedResult, Recommended
from app.services import ranking, recommend
from app.services.mentions import sources_for
from app.services.opening_hours import arrival_minute, leave_minute
from app.tags import dish_tags, label_of

TOP = 5


async def search_by_criteria(
    session: AsyncSession,
    area: Area,
    criteria: Criteria,
    limit: int | None = TOP,
    taste: recommend.Taste | None = None,
    skip: set | None = None,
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
    minute = arrival_minute(criteria.arrive_at, day=criteria.arrive_date)
    leave = leave_minute(minute, criteria.leave_at) if criteria.leave_at else None
    rows = await session.execute(
        select(*columns(minute, leave), distance.label("distance")).where(*where)
    )

    required = ranking.group_criteria(criteria.category, criteria.required)
    preferred = ranking.group_criteria(criteria.category, criteria.preferred)
    excluded = set(criteria.excluded)
    dishes = dish_tags(criteria.category) & set(criteria.required + criteria.preferred)
    other_dish = 0
    ranked: list[Match] = []
    unknown_hours = missing_required = closed = 0
    candidates = [(row, to_out(row, row.distance)) for row in rows]
    popular = any(out.recent_sources for _, out in candidates)
    reviewed = any(out.review_count for _, out in candidates)
    hidden_by_me = 0
    community = {}
    if taste:
        community = await taste.community(session, [row.Place.id for row, _ in candidates])
    for row, out in candidates:
        place = row.Place
        if skip and place.id in skip:
            continue
        if taste and place.id in taste.hidden:
            hidden_by_me += 1
            continue
        own = ranking.tag_confidence(
            place.category, place.name, place.sub_tags, list(row.tags or [])
        )
        tags = ranking.add_mentions(place.category, own, out.mentions)
        tags = ranking.add_reviews(place.category, tags, out.review_tags)
        if excluded & tags.keys():
            continue
        if dishes and not dishes & tags.keys():
            other_dish += 1
            continue
        if any(not ranking.best(c, tags) for c in required):
            missing_required += 1
            continue
        # Chắc chắn đóng vào giờ đến, hoặc đóng trước giờ về, thì loại cứng (mục 14).
        if row.is_open is False or row.stays is False:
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
        if reviewed:
            components["rating"] = ranking.rating_value(out.rating, out.review_count)
        if popular:
            components["popularity"] = min(out.recent_sources / ranking.POPULAR_SOURCES, 1.0)
        if preferred:
            components["match"] = sum(ranking.best(c, tags) for c in preferred) / len(preferred)
        because = []
        if taste and taste.profile:
            components["content"], shared = recommend.content_score(taste.profile, tags)
            if shared:
                names = ", ".join(label_of(t) for t in shared)
                because.append(f"Giống quán bạn thích: {names}")
        if community:
            components["community"] = community.get(place.id, 0.0)
            if place.id in community:
                because.append("Người thích quán giống bạn cũng thích quán này")
        recommended = {
            c.label: count for c in matched if (count := sources_for(out.mentions, c.keys))
        }
        ranked.append(
            Match(
                place=out,
                score=round(ranking.score(components), 4),
                breakdown=ranking.breakdown(components),
                because=because,
                matched=[c.label for c in matched],
                missing=[c.label for c in wanted if c not in matched],
                guessed=[
                    c.label
                    for c in matched
                    if c.label not in recommended
                    and ranking.best(c, own) < ranking.MANUAL_CONFIDENCE
                    and not any(k in out.review_tags for k in c.keys)
                ],
                recommended=[Recommended(label=k, sources=v) for k, v in recommended.items()],
            )
        )
    ranked.sort(key=lambda m: (-m.score, m.place.distance_m, str(m.place.id)))

    notes = []
    if hidden_by_me:
        notes.append(f"Đã ẩn {hidden_by_me} quán bạn đánh dấu không hợp.")
    if closed:
        when = f"lúc {criteria.arrive_at}" if criteria.arrive_at else "lúc này"
        if criteria.leave_at:
            when += f" (hoặc đóng trước {criteria.leave_at})"
        if criteria.arrive_date:
            when += f" ngày {criteria.arrive_date:%d/%m}"
        notes.append(f"Đã loại {closed} quán đóng cửa {when}.")
    if unknown_hours:
        notes.append(f"{unknown_hours} quán bị ẩn vì chưa rõ giờ mở cửa.")
    if other_dish:
        notes.append(f"{other_dish} quán chưa có dữ liệu về món bạn chọn nên không được gợi ý.")
    if missing_required:
        notes.append(
            f"{missing_required} quán chưa có dữ liệu đạt tiêu chí bắt buộc "
            "(có thể chỉ vì chưa được gắn tag)."
        )
    # Đã có quán khớp thì quán không khớp tiêu chí nào chỉ làm nhiễu bản đồ và danh sách.
    if any(m.matched for m in ranked):
        hidden = sum(not m.matched for m in ranked)
        if hidden:
            ranked = [m for m in ranked if m.matched]
            notes.append(f"Đã ẩn {hidden} quán không khớp tiêu chí nào.")
    if limit and len(ranked) < limit:
        notes.append("Ít kết quả: thử mở rộng bán kính hoặc chuyển tiêu chí sang ưu tiên.")
    return RankedResult(
        criteria=criteria, radius_m=radius, total=len(ranked), matches=ranked[:limit], notes=notes
    )
