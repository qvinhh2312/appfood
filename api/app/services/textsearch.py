"""Ô tìm: một câu gõ ra danh sách quán. Tên và vị trí lọc thẳng trong SQL; tiêu chí và giá đi
qua đúng dịch vụ tìm theo tiêu chí mà bảng tick và trợ lý đang dùng. Không gọi LLM."""

from datetime import datetime

from geoalchemy2 import Geography
from sqlalchemy import Integer, case, cast, func, literal, select
from sqlalchemy.dialects.postgresql import INT4RANGE
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place
from app.routers.places import _like, columns, name_matches, to_out
from app.schemas import Area, Center, Criteria, TextSearchRequest, TextSearchResult
from app.services import recommend, textquery
from app.services.landmarks import Spot, exact_landmark, fold, street_spot
from app.services.opening_hours import VN_TZ, WEEK_MINUTES, week_minute
from app.services.search import search_by_criteria
from app.tags import label_of

NEAR_RADIUS_M = 1500  # "gần X": quanh X
STREET_RADIUS_M = 5000  # "trên đường X": đủ dài cho cả con đường
# Tìm tên chưa chọn vùng: cả thành phố (Hà Nội nội thành rộng chưa tới 30 km), gần trước.
CITY_WIDE_M = 40_000
SIMILAR = 0.5  # độ giống tối thiểu khi gõ sai chính tả
MIN_FUZZY = 4
KIND_LABELS = {"restaurant": "Quán ăn", "cafe": "Cafe"}


async def _place_reading(session: AsyncSession, text: str):
    """Chọn cách đọc "gần X" mà X là chỗ hoặc đường có thật; không có thì để nguyên làm tên."""
    for before, rest, street in textquery.split_place(text):
        words = rest.split()
        for end in range(len(words), 0, -1):
            candidate = " ".join(words[:end])
            spot = None if street else exact_landmark(candidate)
            spot = spot or await street_spot(session, candidate)
            if spot:
                leftover = f"{before} {' '.join(words[end:])}".strip()
                return (leftover, candidate, street), spot
    return None, None


def _clock(text: str) -> int:
    """Phút trong tuần của "HH:MM" hôm nay, giờ Hà Nội."""
    hour, minute = map(int, text.split(":"))
    return week_minute(datetime.now(VN_TZ).replace(hour=hour, minute=minute))


def _hours(kind: str | None) -> list:
    if kind == "late":
        return [Place.open_minutes.bool_op("@>")(literal(_clock("22:01"), Integer))]
    if kind == "early":
        return [Place.open_minutes.bool_op("@>")(literal(_clock("06:30"), Integer))]
    if kind == "always":
        week = func.int4range(0, WEEK_MINUTES, type_=INT4RANGE)
        return [Place.open_minutes.bool_op("@>")(week)]
    return []


def _address(parsed: textquery.Parsed) -> list:
    if not (parsed.street and parsed.place):
        return []
    street = _like(parsed.place)
    return [func.unaccent(Place.address).ilike(func.unaccent(street), escape="\\")]


def _understood(parsed: textquery.Parsed, spot: Spot | None) -> list[str]:
    found = []
    if parsed.category:
        found.append(KIND_LABELS[parsed.category])
    if parsed.name:
        found.append(f"tên có “{parsed.name}”")
    if parsed.here:
        found.append("quanh đây")
    if spot:
        found.append(f"trên đường {parsed.place}" if parsed.street else f"gần {spot.label}")
    found += [label_of(tag) for tag in parsed.tags]
    if parsed.price:
        value, ceiling = parsed.price
        found.append(f"{'dưới' if ceiling else 'khoảng'} {value}k")
    if parsed.hours:
        found.append(textquery.HOUR_LABELS[parsed.hours])
    return found


async def search(
    session: AsyncSession, body: TextSearchRequest, taste: recommend.Taste | None = None
) -> TextSearchResult:
    reading, spot = await _place_reading(session, body.q)
    parsed = textquery.parse(body.q, reading)
    if not parsed.structured:
        words = parsed.name.split()
        kind = textquery.kind_of(words)
        if not words:  # chỉ gõ mỗi chữ loại quán, ví dụ "cafe"
            parsed.name, parsed.category = "", kind

    area = body.area
    center = None
    if spot:
        radius = STREET_RADIUS_M if parsed.street else NEAR_RADIUS_M
        area = Area(lat=spot.lat, lng=spot.lng, radius_m=radius)
        label = f"Đường {parsed.place}" if parsed.street else spot.label
        center = Center(label=label, lat=spot.lat, lng=spot.lng)
    understood = _understood(parsed, spot)

    if parsed.tags or parsed.price:
        found = await _by_criteria(session, body, parsed, area, taste)
    else:
        if body.city_wide and not spot:
            area = area.model_copy(update={"radius_m": CITY_WIDE_M})
        found = await _by_name(session, body, parsed, area)
    return TextSearchResult(understood=understood, category=parsed.category, center=center, **found)


async def _by_criteria(session, body, parsed, area, taste) -> dict:
    category = parsed.category or "restaurant"
    price = textquery.price_tags(category, *parsed.price) if parsed.price else []
    notes = []
    name = parsed.name or None
    extra = (*_address(parsed), *_hours(parsed.hours))

    async def run(name):
        criteria = Criteria(
            category=category,
            required=price,  # giá là điều kiện: quán chưa ai ghi mức giá thì không đoán
            preferred=[t for t in parsed.tags if t not in price],
            excluded=[],
            name_query=name,
            open_now=body.open_now,
        )
        return await search_by_criteria(
            session, area, criteria, limit=min(body.limit, 50), taste=taste, also=extra
        )

    result = await run(name)
    if name and not result.matches:
        named = await session.scalar(
            select(func.count()).select_from(Place).where(name_matches(name))
        )
        if not named:
            notes.append(f"Chưa hiểu “{name}”, mình bỏ qua chữ đó.")
            result = await run(None)
    notes += result.notes
    if price and not result.matches:
        notes.append("Dữ liệu giá còn rất ít: chỉ quán có người ghi mức đã trả mới lọc ra được.")
    why = {}
    for match in result.matches:
        line = f"Khớp: {', '.join(match.matched)}"
        if match.guessed:
            line += f" (đoán từ tên hoặc bản đồ: {', '.join(match.guessed)})"
        why[str(match.place.id)] = line
    return {
        "places": [m.place for m in result.matches],
        "total": result.total,
        "unknown_hours": 0,
        "notes": notes,
        "why": why,
    }


async def _by_name(session, body, parsed, area: Area) -> dict:
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(area.lng, area.lat), 4326), Geography)
    distance = func.ST_Distance(Place.geom, origin)
    minute = week_minute()
    base = [Place.status == "open", func.ST_DWithin(Place.geom, origin, area.radius_m)]
    categories = [parsed.category] if parsed.category else [c.value for c in body.category]
    if categories:
        base.append(Place.category.in_(categories))
    base += _address(parsed)
    notes: list[str] = []
    unknown_hours = 0
    hours = _hours(parsed.hours)
    if body.open_now:
        hours.append(Place.open_minutes.bool_op("@>")(literal(minute, Integer)))

    async def count(*where):
        return await session.scalar(select(func.count()).select_from(Place).where(*where))

    async def rows(where, *order):
        found = await session.execute(
            select(*columns(minute), distance.label("distance"))
            .where(*where)
            .order_by(*order, distance, Place.id)
            .limit(body.limit)
        )
        return [to_out(row, row.distance) for row in found]

    name = parsed.name
    where = [*base, *([name_matches(name)] if name else [])]
    if hours:
        unknown_hours = await count(*where, Place.open_minutes.is_(None))
    where += hours
    order = []
    if name and fold(name) != name.lower():  # gõ có dấu: đúng dấu đứng trước
        order.append(case((Place.name.ilike(_like(name), escape="\\"), 0), else_=1))
    total = await count(*where)
    places = await rows(where, *order) if total else []

    if not total and name and len(fold(name)) >= MIN_FUZZY:
        # Không đúng chữ nào: tìm tên gần giống, và nói rõ là gần giống.
        likeness = func.word_similarity(
            func.unaccent(func.lower(literal(name))), func.unaccent(func.lower(Place.name))
        )
        where = [*base, likeness >= SIMILAR, *hours]
        total = await count(*where)
        if total:
            places = await rows(where, likeness.desc())
            notes.append(f"Không thấy tên có đúng chữ “{name}”, đây là những tên gần giống.")
    if parsed.hours or body.open_now:
        if unknown_hours:
            notes.append(f"{unknown_hours} quán bị ẩn vì chưa rõ giờ mở cửa.")
    return {
        "places": places,
        "total": total,
        "unknown_hours": unknown_hours,
        "notes": notes,
    }
