"""Tìm theo tiêu chí trong vùng ghim. Dùng chung cho bảng tick và agent."""

from geoalchemy2 import Geography
from sqlalchemy import cast, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Mention, Place, PlaceAttribute, Review
from app.routers.places import MIN_RADIUS_M, columns, name_matches, to_out
from app.schemas import Area, Criteria, CriterionScore, Match, Quality, RankedResult, Recommended
from app.services import quality, ranking, recommend
from app.services.mentions import sources_for
from app.services.opening_hours import arrival_minute, leave_minute
from app.services.peers import peers_for
from app.tags import dish_tags, label_of

TOP = 5
CANDIDATES = 500
# Không có gì để so khớp thì phải nói, kẻo danh sách theo độ gần bị hiểu là gợi ý hợp gu.
PLAIN = (
    "Chưa lọc theo điều gì bạn cần: mấy quán này đứng trên nhờ gần và thông tin đầy đủ hơn, "
    "chưa phải quán hợp ý."
)


# Ít lượt thì điểm bị kéo về mức chung, như cách xếp danh sách bên web.
PRIOR_STARS, PRIOR_WEIGHT = 3.5, 5


def _stars(place) -> float:
    total = (place.rating or 0) * place.review_count + PRIOR_STARS * PRIOR_WEIGHT
    return total / (place.review_count + PRIOR_WEIGHT)


async def search_by_criteria(
    session: AsyncSession,
    area: Area,
    criteria: Criteria,
    limit: int | None = TOP,
    taste: recommend.Taste | None = None,
    skip: set | None = None,
    also: tuple = (),  # điều kiện SQL thêm, ví dụ địa chỉ trên một con đường
    by_rating: bool = False,  # điểm đánh giá đứng trước, rồi mới tới điểm hợp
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
        *also,
    ]
    if criteria.name_query:
        where.append(name_matches(criteria.name_query))
    named = dish_tags(criteria.category) & set(criteria.required + criteria.preferred)
    minute = arrival_minute(criteria.arrive_at, day=criteria.arrive_date)
    leave = leave_minute(minute, criteria.leave_at) if criteria.leave_at else None
    # Bán kính rộng có hàng nghìn quán: chỉ đem một số có hạn đi xếp hạng. Quán đã có dữ liệu
    # (đánh giá, tag nhập tay, bài đăng) luôn được xét trước, còn lại lấy theo độ gần.
    known = or_(
        exists().where(Review.place_id == Place.id, Review.status == "approved"),
        exists().where(PlaceAttribute.place_id == Place.id),
        exists().where(Mention.place_id == Place.id),
    )
    nearest = select(Place.id).where(*where)
    dish_words = ranking.name_words(named)
    if dish_words:
        # Hỏi món cụ thể thì quán có tên nhắc tới món đó cũng được giữ, dù ở xa hơn.
        known = or_(known, *(name_matches(word) for word in dish_words))
    candidates_ids = nearest.order_by(known.desc(), distance, Place.id).limit(CANDIDATES)
    rows = await session.execute(
        select(*columns(minute, leave), distance.label("distance")).where(
            Place.id.in_(candidates_ids)
        )
    )

    required = ranking.group_criteria(criteria.category, criteria.required)
    preferred = ranking.group_criteria(criteria.category, criteria.preferred)
    excluded = set(criteria.excluded)
    dishes = named
    other_dish = 0
    ranked: list[Match] = []
    unknown_hours = missing_required = closed = 0
    candidates = [(row, to_out(row, row.distance)) for row in rows]
    popular = any(out.recent_sources for _, out in candidates)
    reviewed = any(out.review_count for _, out in candidates)
    # Điểm đánh giá tính riêng cho điều đang tìm: quán được khen đẹp để chụp ảnh không vì thế mà
    # đứng đầu khi người ta đi nhậu.
    board = None
    if reviewed:
        asked = {tag: 1.0 for tag in criteria.required + criteria.preferred}
        if taste:
            asked |= {tag: value for tag, value in taste.profile.items() if value > 0}
        board = quality.Board(
            criteria.category,
            await quality.evidence_for(session, criteria.category),
            required + preferred,
            asked,
        )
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
        graded = None
        if board:
            total, parts = board.score(place.id)
            components["quality"] = total / 5
            if place.id in board.by_place:
                graded = Quality(
                    score=round(total, 2),
                    reviews=len(board.by_place[place.id]),
                    prior_count=board.prior_count,
                    mean=round(board.mean, 2),
                    parts=[
                        CriterionScore(
                            label=part.label,
                            score=round(part.score, 2),
                            importance=part.importance,
                            reviews=part.reviews,
                        )
                        for part in parts
                    ],
                )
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
                quality=graded,
            )
        )
    ranked.sort(
        key=lambda m: (
            -_stars(m.place) if by_rating else 0.0,
            -m.score,
            m.place.distance_m,
            str(m.place.id),
        )
    )

    notes = []
    if by_rating and any(m.place.review_count for m in ranked):
        notes.append("Quán có điểm đánh giá cao được xếp trước.")
    if hidden_by_me:
        notes.append(f"Đã ẩn {hidden_by_me} quán bạn đã bấm không thích.")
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
    # Có điều cần tìm thì chỉ quán có bằng chứng khớp ít nhất một điều mới là gợi ý.
    if required or preferred:
        hidden = sum(not m.matched for m in ranked)
        ranked = [m for m in ranked if m.matched]
        if hidden and ranked:
            notes.append(f"Đã ẩn {hidden} quán không khớp tiêu chí nào.")
        elif hidden:
            wanted_labels = ", ".join(c.label for c in required + preferred)
            notes.append(
                f"Chưa quán nào trong vùng có dữ liệu về: {wanted_labels}. "
                f"Đã xét {hidden} quán nhưng không gợi ý bừa."
            )
    if limit == TOP and ranked and len(ranked) < limit:  # chỉ nhắc ở bảng gợi ý ngắn
        notes.append("Ít kết quả: thử mở rộng bán kính hoặc chuyển tiêu chí sang ưu tiên.")
    if limit == TOP and ranked and not (required or preferred or dishes or criteria.name_query):
        notes.append(PLAIN)
    top = ranked[:limit]
    # "Giống bạn": theo điều vừa tick; chưa tick gì thì theo đặc điểm trong gu đã nhớ.
    ticked = set(criteria.required + criteria.preferred)
    if not ticked and taste:
        ticked = {tag for tag, value in taste.profile.items() if value > 0}
    similar = await peers_for(session, [m.place.id for m in top], ticked)
    for match in top:
        match.peers = similar.get(match.place.id)
    return RankedResult(
        criteria=criteria, radius_m=radius, total=len(ranked), matches=top, notes=notes
    )
