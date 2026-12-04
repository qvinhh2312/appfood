"""Mật khẩu và phiên đăng nhập. Máy chủ chỉ giữ bản băm của cả hai."""

import asyncio
import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import Depends, Header, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Session, User

SESSION_LIFE = timedelta(days=30)
_COST = {"n": 2**14, "r": 8, "p": 1, "dklen": 32}


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, **_COST)


async def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = await asyncio.to_thread(_scrypt, password, salt)
    return f"scrypt${salt.hex()}${digest.hex()}"


# Email không tồn tại vẫn băm một lần, để thời gian trả lời không lộ email nào đã đăng ký.
_NOBODY = f"scrypt${'00' * 16}${'00' * 32}"


async def check_password(password: str, stored: str | None) -> bool:
    _, salt, digest = (stored or _NOBODY).split("$")
    found = await asyncio.to_thread(_scrypt, password, bytes.fromhex(salt))
    return hmac.compare_digest(found, bytes.fromhex(digest)) and stored is not None


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def open_session(session: AsyncSession, user: User) -> str:
    """Tạo phiên mới và dọn phiên hết hạn. Người gọi tự commit."""
    await session.execute(delete(Session).where(Session.expires_at < datetime.now(UTC)))
    token = secrets.token_urlsafe(32)
    session.add(
        Session(
            token_hash=token_hash(token),
            user_id=user.id,
            expires_at=datetime.now(UTC) + SESSION_LIFE,
        )
    )
    return token


def bearer(authorization: str | None = Header(None)) -> str | None:
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    return token.strip() if scheme.lower() == "bearer" and token.strip() else None


async def find_user(session: AsyncSession, token: str) -> User | None:
    return await session.scalar(
        select(User)
        .join(Session, Session.user_id == User.id)
        .where(Session.token_hash == token_hash(token), Session.expires_at > datetime.now(UTC))
    )


async def optional_user(
    token: str | None = Depends(bearer), session: AsyncSession = Depends(get_session)
) -> User | None:
    """Khách thì None. Gửi mã đăng nhập hỏng hoặc hết hạn thì báo, không âm thầm coi là khách."""
    if token is None:
        return None
    user = await find_user(session, token)
    if user is None:
        raise HTTPException(401, "Phiên đăng nhập đã hết, bạn đăng nhập lại nhé.")
    return user


async def current_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(401, "Bạn cần đăng nhập.")
    return user
