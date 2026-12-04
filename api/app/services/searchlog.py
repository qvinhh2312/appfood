"""Ghi lại lượt tìm. Hỏng chỗ này thì người dùng vẫn phải có kết quả, nên lỗi chỉ ghi log."""

import logging
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, exists
from sqlalchemy.exc import SQLAlchemyError

from app.db import SessionLocal
from app.models import SearchEvent, SearchImpression, SearchSession
from app.schemas import Area, RankedResult
from app.services import ranking, recommend

log = logging.getLogger("appfood.searchlog")

RETENTION = timedelta(days=180)
SHOWN = 20  # vị trí xa hơn thì gần như không ai cuộn tới
TYPING = timedelta(seconds=60)

Row = tuple[uuid.UUID, float | None, str | None]  # quán, điểm, lý do


async def record(
    source: str,
    *,
    device: uuid.UUID | None,
    area: Area,
    total: int,
    shown: Sequence[Row],
    version: str,
    query: str | None = None,
    filters: dict | None = None,
    took_ms: int | None = None,
    replaces: uuid.UUID | None = None,
) -> uuid.UUID | None:
    now = datetime.now(UTC)
    found = uuid.uuid4()
    try:
        async with SessionLocal() as session:
            old = SearchSession.created_at < now - RETENTION
            await session.execute(delete(SearchSession).where(old))
            if replaces:
                await session.execute(
                    delete(SearchSession).where(
                        SearchSession.id == replaces,
                        SearchSession.source == "box",
                        SearchSession.created_at > now - TYPING,
                        ~exists().where(SearchEvent.session_id == replaces),
                    )
                )
            session.add(
                SearchSession(
                    id=found,
                    source=source,
                    actor=recommend.user_hash(device) if device else None,
                    query=query,
                    filters=filters,
                    lat=round(area.lat, 3),
                    lng=round(area.lng, 3),
                    radius_m=area.radius_m,
                    results=total,
                    took_ms=took_ms,
                    ranking_version=version,
                )
            )
            await session.flush()
            session.add_all(
                SearchImpression(
                    session_id=found,
                    position=position,
                    place_id=place,
                    score=score,
                    reason=reason[:300] if reason else None,
                )
                for position, (place, score, reason) in enumerate(shown[:SHOWN], 1)
            )
            await session.commit()
    except SQLAlchemyError as error:
        log.error("Không ghi được lượt tìm: %s", type(error).__name__)
        return None
    return found


async def ranked(
    source: str,
    result: RankedResult,
    area: Area,
    device: uuid.UUID | None,
    took_ms: int | None = None,
) -> uuid.UUID | None:
    """Lượt tìm theo tiêu chí, từ bảng tick hoặc trợ lý."""
    return await record(
        source,
        device=device,
        area=area,
        total=result.total,
        shown=[(m.place.id, m.score, ", ".join(m.matched) or None) for m in result.matches],
        version=ranking.VERSION,
        filters=result.criteria.model_dump(mode="json", exclude_defaults=True),
        took_ms=took_ms,
    )
