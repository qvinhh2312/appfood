"""Kiểm dữ liệu quán: chỗ nào cần người xem lại. Chỉ đọc, không tự sửa.

Các phép đoán (trùng, sai loại) chỉ là gợi ý để mở quán ra kiểm; người quản trị quyết.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.areas import AREAS
from app.schemas import DataCheck, DataCheckPlace, DataReport

KINDS = ("restaurant", "cafe", "photobooth")
SHOWN = 50
NEAR_M = 50
SIMILAR = 0.8  # tên giống nhau từ mức này và đứng sát nhau thì nghi trùng
OLD = timedelta(days=180)
HANOI = (20.55, 105.28, 21.39, 106.02)  # nam, tây, bắc, đông: khung bao gần đúng

# Mẫu so với tên đã viết thường.
PHONE = r"(\+84|0)([ .-]?[0-9]){8,10}"
CAFE_WORDS = r"(^| )(cafe|café|cà phê|coffee)( |$)"
FOOD_WORDS = r"^(phở|bún|cơm|miến|lẩu|nhà hàng|quán ăn)( |$)"
# Chữ trong tên cho thấy có thể không phải nơi ăn uống. Chỉ để người xem lại, vẫn có báo nhầm.
NOT_FOOD_WORDS = (
    r"(rèm|cửa lưới|laptop|mobile|điện thoại|đồ da|2hand|thuê xe|cho thuê|sửa chữa|bất động sản"
    r"|nội thất|máy chiếu|máy tính|thời trang|giày|túi xách|mỹ phẩm|thẩm mỹ|massage|(^| )spa( |$)"
    r"|công ty|vật tư|thiết bị|phụ tùng|du học|bảo hiểm|dạy thêm|gia sư|trung tâm dạy|anh ngữ)"
)


def _inside(alias: str, area: str) -> tuple[str, dict]:
    if not area:
        return "true", {}
    south, west, north, east = AREAS[area]
    box = "ST_MakeEnvelope(:west, :south, :east, :north, 4326)"
    sql = f"ST_Intersects({alias}.geom::geometry, {box})"
    return sql, {"south": south, "west": west, "north": north, "east": east}


async def _ask(session: AsyncSession, sql: str, values: dict):
    query = text(sql).bindparams(bindparam("kinds", expanding=True))
    return list(await session.execute(query, {"kinds": list(KINDS), **values}))


async def _check(session, key: str, label: str, where: str, values: dict, detail: str) -> DataCheck:
    rows = await _ask(
        session,
        f"""
        SELECT p.id, p.name, p.address, {detail} AS detail, count(*) OVER () AS total
        FROM places p
        WHERE p.status = 'open' AND p.category IN :kinds AND {where}
        ORDER BY p.data_updated_at DESC, p.id
        LIMIT {SHOWN}
        """,
        values,
    )
    return _found(key, label, rows)


def _found(key: str, label: str, rows) -> DataCheck:
    places = [
        DataCheckPlace(id=r.id, name=r.name, address=r.address, detail=r.detail) for r in rows
    ]
    return DataCheck(key=key, label=label, count=rows[0].total if rows else 0, places=places)


async def _duplicates(session: AsyncSession, area: str) -> DataCheck:
    inside, values = _inside("p", area)
    rows = await _ask(
        session,
        f"""
        SELECT p.id, p.name, p.address,
               'Cách ' || round(ST_Distance(p.geom, q.geom))
               || ' m có "' || q.name || '"' AS detail,
               count(*) OVER () AS total
        FROM places p
        JOIN places q ON p.id < q.id AND ST_DWithin(p.geom, q.geom, {NEAR_M})
             AND similarity(unaccent(lower(p.name)), unaccent(lower(q.name))) >= {SIMILAR}
        WHERE p.status = 'open' AND q.status = 'open'
              AND p.category IN :kinds AND q.category IN :kinds AND {inside}
        ORDER BY greatest(p.data_updated_at, q.data_updated_at) DESC, p.id
        LIMIT {SHOWN}
        """,
        values,
    )
    return _found("duplicate", "Nghi trùng quán", rows)


async def report(session: AsyncSession, area: str) -> DataReport:
    """`area` trống là mọi khu vực."""
    inside, values = _inside("p", area)
    south, west, north, east = HANOI
    old = {"old": datetime.now(UTC) - OLD}
    checks = [
        await _duplicates(session, area),
        await _check(
            session,
            "phone",
            "Tên dính số điện thoại",
            f"lower(p.name) ~ :phone AND {inside}",
            values | {"phone": PHONE},
            "NULL",
        ),
        await _check(
            session,
            "hours",
            "Giờ mở cửa không đọc được",
            f"p.opening_hours ->> 'raw' IS NOT NULL AND p.open_minutes IS NULL AND {inside}",
            values,
            "p.opening_hours ->> 'raw'",
        ),
        await _check(
            session,
            "category",
            "Loại có vẻ không khớp tên",
            "((p.category = 'restaurant' AND lower(p.name) ~ :cafe) "
            f"OR (p.category = 'cafe' AND lower(p.name) ~ :food)) AND {inside}",
            values | {"cafe": CAFE_WORDS, "food": FOOD_WORDS},
            "CASE p.category WHEN 'cafe' THEN 'Đang ghi là cafe' ELSE 'Đang ghi là quán ăn' END",
        ),
        await _check(
            session,
            "not_food",
            "Có vẻ không phải nơi ăn uống",
            f"lower(p.name) ~ :junk AND {inside}",
            values | {"junk": NOT_FOOD_WORDS},
            "CASE p.category WHEN 'cafe' THEN 'Đang ghi là cafe' ELSE 'Đang ghi là quán ăn' END",
        ),
        await _check(
            session,
            "name",
            "Tên quá ngắn hoặc chỉ có số",
            f"(char_length(trim(p.name)) < 3 OR p.name ~ '^[0-9 .-]+$') AND {inside}",
            values,
            "NULL",
        ),
        await _check(
            session,
            "stale",
            f"Lần kiểm đã quá {OLD.days} ngày",
            f"p.verified_at < :old AND {inside}",
            values | old,
            "NULL",
        ),
        # Không theo khu vực: toạ độ sai thì nằm ngoài mọi khu.
        await _check(
            session,
            "outside",
            "Toạ độ ngoài Hà Nội",
            "NOT ST_Intersects(p.geom::geometry, "
            "ST_MakeEnvelope(:west, :south, :east, :north, 4326))",
            {"south": south, "west": west, "north": north, "east": east},
            "round(ST_Y(p.geom::geometry)::numeric, 4) || ', ' "
            "|| round(ST_X(p.geom::geometry)::numeric, 4)",
        ),
    ]
    total, address, hours, tags, unchecked = (
        await _ask(
            session,
            f"""
            SELECT count(*),
                   count(*) FILTER (WHERE p.address IS NULL),
                   count(*) FILTER (WHERE p.open_minutes IS NULL),
                   count(*) FILTER (WHERE NOT EXISTS (
                       SELECT 1 FROM place_attributes a WHERE a.place_id = p.id)),
                   count(*) FILTER (WHERE p.verified_at IS NULL)
            FROM places p
            WHERE p.status = 'open' AND p.category IN :kinds AND {inside}
            """,
            values,
        )
    )[0]
    missing = {
        "Chưa có địa chỉ": address,
        "Chưa rõ giờ mở cửa": hours,
        "Chưa có đặc điểm nào": tags,
        "Chưa ai kiểm": unchecked,
    }
    return DataReport(total=total, missing=missing, checks=checks)
