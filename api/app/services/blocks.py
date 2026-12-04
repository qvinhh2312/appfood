"""Ai không được thấy ai."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Block, User


async def apart(session: AsyncSession, viewer: User | None) -> set[uuid.UUID]:
    """Người mình đã chặn và người đã chặn mình: hồ sơ và hoạt động của nhau không hiện."""
    if viewer is None:
        return set()
    mine = await session.scalars(select(Block.blocked_id).where(Block.blocker_id == viewer.id))
    theirs = await session.scalars(select(Block.blocker_id).where(Block.blocked_id == viewer.id))
    return set(mine) | set(theirs)


async def blocked_by(session: AsyncSession, viewer: User | None) -> set[uuid.UUID]:
    """Chỉ người mình đã chặn."""
    if viewer is None:
        return set()
    return set(await session.scalars(select(Block.blocked_id).where(Block.blocker_id == viewer.id)))
