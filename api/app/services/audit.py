"""Nhật ký thao tác quản trị. Ghi trong cùng giao dịch với thao tác."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AdminAction


def record(session: AsyncSession, action: str, target: uuid.UUID | None, **detail) -> None:
    session.add(AdminAction(action=action, target_id=target, detail=detail or None))
