"""Bộ tiêu chí đang dùng và hồ sơ tiêu chí của một quán, tính từ đánh giá đã duyệt."""

import uuid
from collections import Counter

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ReviewCriterion
from app.services import quality
from app.tags import budget_tags, label_of


async def current(session: AsyncSession, category: str) -> list[ReviewCriterion]:
    """Version lớn nhất đang bật của loại quán; loại không có bộ tiêu chí thì rỗng."""
    of = ReviewCriterion
    latest = select(func.max(of.version)).where(of.category == category, of.active)
    return list(
        await session.scalars(
            select(of)
            .where(of.category == category, of.active, of.version == latest.scalar_subquery())
            .order_by(of.position, of.code)
        )
    )


async def profile(session: AsyncSession, place: uuid.UUID, category: str) -> dict:
    """Mỗi tiêu chí: bao nhiêu người khen, chê, và tỷ lệ khen có tính độ mới và độ tin."""
    criteria = await current(session, category)
    found = await quality.evidence_for(session, category) if criteria else []
    quality.set_trust(found)
    mine = [r for r in found if r.place == place]
    rows = []
    for criterion in criteria:
        votes = [
            (quality.age_weight(r) * r.weight_trust, r.ticks[criterion.code])
            for r in mine
            if criterion.code in r.ticks
        ]
        if not votes:
            continue
        good = sum(1 for _, liked in votes if liked)
        rows.append(
            {
                "code": criterion.code,
                "group": criterion.group_label,
                "label": criterion.label,
                "good": good,
                "bad": len(votes) - good,
                "share": round(sum(w for w, liked in votes if liked) / sum(w for w, _ in votes), 2),
            }
        )
    prices = budget_tags(category)
    paid = Counter(tag for r in mine for tag in r.tags if tag in prices)
    return {
        "reviews": len(mine),
        "criteria": rows,
        "paid": [{"key": k, "label": label_of(k), "count": n} for k, n in paid.most_common()],
    }
