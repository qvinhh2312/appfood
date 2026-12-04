"""Những điều người duyệt nên để mắt tới. Chỉ gợi ý: không tự ẩn hay xoá đánh giá nào, và một
đánh giá chê không vì thế mà bị coi là giả."""

from collections import Counter

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Review, User
from app.services import quality


async def signals(session: AsyncSession, reviews: list[Review]) -> dict:
    if not reviews:
        return {}
    users = {
        u.id: u
        for u in await session.scalars(
            select(User).where(User.id.in_([r.user_id for r in reviews if r.user_id]))
        )
    }
    bodies = await session.scalars(select(Review.body).where(Review.body.is_not(None)))
    copies = Counter(quality.plain(b) for b in bodies)
    found = {}
    for review in reviews:
        notes = []
        user = users.get(review.user_id)
        if user and user.team:
            notes.append("Đội khảo sát")
        if user and (review.created_at - user.created_at).days < quality.NEW_ACCOUNT_DAYS:
            notes.append(f"Tài khoản mới dưới {quality.NEW_ACCOUNT_DAYS} ngày")
        if review.user_id:
            that_day = await session.scalar(
                select(func.count())
                .select_from(Review)
                .where(
                    Review.user_id == review.user_id,
                    func.date(Review.created_at) == func.date(review.created_at),
                )
            )
            if that_day > quality.BURST_PER_DAY:
                notes.append(f"Người này gửi {that_day} đánh giá trong một ngày")
        text = quality.plain(review.body)
        if len(text) >= quality.COPIED_TEXT_MIN and copies[text] > 1:
            notes.append("Chữ giống hệt một đánh giá khác")
        neighbours = await session.scalar(
            select(func.count())
            .select_from(Review)
            .where(
                Review.place_id == review.place_id,
                Review.author_hash == review.author_hash,
                Review.id != review.id,
                Review.status != "rejected",
            )
        )
        if neighbours:
            notes.append("Cùng một mạng đã có đánh giá khác cho quán này")
        found[review.id] = notes
    return found
