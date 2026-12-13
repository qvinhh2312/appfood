"""Tài khoản: đăng ký, đăng nhập, hồ sơ, lịch sử đánh giá và trò chuyện.

Không gửi được email nên chưa xác minh địa chỉ và chưa có "quên mật khẩu".
"""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_session
from app.models import (
    Conversation,
    Interaction,
    Place,
    PlaceNote,
    PlaceSuggestion,
    Review,
    SearchSession,
    Session,
    User,
)
from app.people import (
    AGE_GROUPS,
    BUDGETS,
    COMPANY,
    GENDERS,
    LIKES,
    MIN_ACCOUNT_AGE,
    VEHICLES,
    age_of,
)
from app.routers.chat import get_redis, resumable
from app.routers.reviews import review_out
from app.schemas import (
    AccountOut,
    AdminReview,
    ConversationDetail,
    ConversationItem,
    GoogleSignIn,
    LoginRequest,
    PasswordChange,
    PasswordConfirm,
    ProfileInput,
    Publicity,
    RegisterRequest,
    SignedIn,
)
from app.services import accounts, google, identity, limits, photos, recommend
from app.services.accounts import bearer, current_user

router = APIRouter(prefix="/account", tags=["account"])
log = logging.getLogger("appfood.account")

HISTORY = 50


def _out(user: User) -> AccountOut:
    fields = {name: getattr(user, name, None) for name in AccountOut.model_fields}
    return AccountOut.model_validate(
        fields | {"prefs": user.prefs or {}, "has_password": bool(user.password_hash)}
    )


async def _quota(redis: Redis, kind: str, who: str, per_person: int, total: int, message: str):
    try:
        over = await limits.take(redis, kind, who, per_person, total)
    except RedisError as error:  # không đếm được thì không cho thử mật khẩu vô hạn
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Tạm thời chưa đăng nhập được, bạn thử lại sau.") from error
    if over:
        raise HTTPException(429, message)


async def _login_quota(redis: Redis, request: Request, email: str):
    """Đếm theo mạng và theo email, để đổi một trong hai cũng không dò được mật khẩu."""
    ip = identity.client_ip(request)
    message = "Thử đăng nhập quá nhiều lần, bạn quay lại vào ngày mai nhé."
    per, total = settings.login_daily_limit, settings.login_daily_limit_total
    await _quota(redis, "login", ip, per, total, message)
    await _quota(redis, "login-email", f"email:{email}", per, total, message)


@router.get("/options")
async def options():
    return {
        "min_age": MIN_ACCOUNT_AGE,
        "genders": GENDERS,
        "ages": AGE_GROUPS,
        "likes": LIKES,
        "budgets": BUDGETS,
        "vehicles": VEHICLES,
        "company": COMPANY,
        "google_client_id": settings.google_client_id or None,
    }


@router.post("/register", response_model=SignedIn, status_code=201)
async def register(
    body: RegisterRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    ip = identity.client_ip(request)
    await _quota(
        redis,
        "signup",
        ip,
        settings.signup_daily_limit,
        settings.signup_daily_limit_total,
        "Hôm nay mạng này đã tạo đủ tài khoản, bạn thử lại vào ngày mai.",
    )
    if await session.scalar(select(User.id).where(User.email == body.email)):
        raise HTTPException(409, "Email này đã có tài khoản. Bạn đăng nhập nhé.")
    device = await _free_device(session, body.device)
    user = User(
        **body.model_dump(
            include={"email", "name", "birth_year", "gender", "likes", "note", "prefs"}
        ),
        password_hash=await accounts.hash_password(body.password),
        device=device,
        device_hash=recommend.user_hash(device),
    )
    session.add(user)
    try:
        await session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "Email này đã có tài khoản. Bạn đăng nhập nhé.") from error
    token = await accounts.open_session(session, user)
    await session.commit()
    await session.refresh(user)
    return SignedIn(token=token, account=_out(user))


async def _free_device(session: AsyncSession, device: uuid.UUID | None) -> uuid.UUID:
    """Mã máy khách gửi lên được giữ nếu chưa thuộc tài khoản nào."""
    if device is None or await session.scalar(select(User.id).where(User.device == device)):
        return uuid.uuid4()
    return device


async def _google(credential: str) -> dict:
    if not settings.google_client_id:
        raise HTTPException(503, "Máy chủ chưa bật đăng nhập Google.")
    try:
        return await google.verify(credential)
    except google.GoogleError as error:
        raise HTTPException(401, str(error)) from error


@router.post("/google", response_model=SignedIn)
async def google_sign_in(
    body: GoogleSignIn,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    found = await _google(body.credential)
    await _login_quota(redis, request, found["email"])
    user = await session.scalar(select(User).where(User.google_sub == found["sub"]))
    if user is None:
        user = await session.scalar(select(User).where(User.email == found["email"]))
        if user:
            # Email đăng ký bằng mật khẩu chưa từng được xác minh: người tạo có thể không phải
            # chủ email. Google vừa chứng minh chủ thật, nên bỏ mật khẩu cũ và mọi phiên cũ.
            user.google_sub, user.password_hash = found["sub"], ""
            await session.execute(delete(Session).where(Session.user_id == user.id))
    if user is None:
        if body.birth_year is None:
            raise HTTPException(428, "Bạn cho mình biết năm sinh để tạo tài khoản nhé.")
        if age_of(body.birth_year) < MIN_ACCOUNT_AGE:
            raise HTTPException(422, f"Tài khoản dành cho người từ {MIN_ACCOUNT_AGE} tuổi.")
        await _quota(
            redis,
            "signup",
            identity.client_ip(request),
            settings.signup_daily_limit,
            settings.signup_daily_limit_total,
            "Hôm nay mạng này đã tạo đủ tài khoản, bạn thử lại vào ngày mai.",
        )
        device = await _free_device(session, body.device)
        user = User(
            email=found["email"],
            name=found["name"],
            birth_year=body.birth_year,
            likes=[],
            prefs={},
            password_hash="",
            google_sub=found["sub"],
            device=device,
            device_hash=recommend.user_hash(device),
        )
        session.add(user)
    try:
        await session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "Chưa tạo được tài khoản, bạn thử lại.") from error
    token = await accounts.open_session(session, user)
    await session.commit()
    await session.refresh(user)
    return SignedIn(token=token, account=_out(user))


@router.post("/login", response_model=SignedIn)
async def login(
    body: LoginRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    await _login_quota(redis, request, body.email)
    user = await session.scalar(select(User).where(User.email == body.email))
    if not await accounts.check_password(body.password, user.password_hash if user else None):
        raise HTTPException(401, "Email hoặc mật khẩu chưa đúng.")
    token = await accounts.open_session(session, user)
    await session.commit()
    return SignedIn(token=token, account=_out(user))


@router.post("/logout", status_code=204)
async def logout(token: str | None = Depends(bearer), session: AsyncSession = Depends(get_session)):
    if token:
        await session.execute(
            delete(Session).where(Session.token_hash == accounts.token_hash(token))
        )
        await session.commit()
    return Response(status_code=204)


@router.get("/me", response_model=AccountOut)
async def me(user: User = Depends(current_user)):
    return _out(user)


@router.put("/me", response_model=AccountOut)
async def update(
    body: ProfileInput,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    for key, value in body.model_dump().items():
        setattr(user, key, value)
    await session.commit()
    await session.refresh(user)
    return _out(user)


@router.post("/password", response_model=SignedIn)
async def password(
    body: PasswordChange,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    """Đổi mật khẩu thì mọi máy khác phải đăng nhập lại."""
    await _login_quota(redis, request, user.email)
    if not await accounts.check_password(body.current, user.password_hash):
        raise HTTPException(403, "Mật khẩu hiện tại chưa đúng.")
    user.password_hash = await accounts.hash_password(body.new)
    await session.execute(delete(Session).where(Session.user_id == user.id))
    token = await accounts.open_session(session, user)
    await session.commit()
    await session.refresh(user)
    return SignedIn(token=token, account=_out(user))


@router.put("/public", response_model=AccountOut)
async def publicity(
    body: Publicity,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    """Bật thì người khác xem được tên, quán muốn đi, đã đi, đánh giá đã duyệt và theo dõi."""
    user.public = body.public
    await session.commit()
    await session.refresh(user)
    return _out(user)


@router.post("/delete", status_code=204)
async def remove(
    body: PasswordConfirm,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    """Xoá tài khoản cùng quán đã lưu, ghi chú, trò chuyện, đánh giá và ảnh."""
    await _login_quota(redis, request, user.email)
    if user.password_hash:
        if not body.password or not await accounts.check_password(
            body.password, user.password_hash
        ):
            raise HTTPException(403, "Mật khẩu chưa đúng.")
    elif not body.credential or (await _google(body.credential))["sub"] != user.google_sub:
        raise HTTPException(403, "Bạn đăng nhập Google lại để xác nhận nhé.")
    images = [
        name
        for row in await session.scalars(select(Review.photos).where(Review.user_id == user.id))
        for name in row
    ]
    images += [
        name
        for row in await session.scalars(
            select(PlaceSuggestion.photos).where(
                PlaceSuggestion.user_id == user.id, PlaceSuggestion.status == "pending"
            )
        )
        for name in row
    ]
    for table in (Interaction, PlaceNote):
        await session.execute(delete(table).where(table.user_hash == user.device_hash))
    await session.execute(delete(SearchSession).where(SearchSession.actor == user.device_hash))
    await session.execute(delete(User).where(User.id == user.id))  # phần còn lại xoá theo
    await session.commit()
    photos.remove(images)
    return Response(status_code=204)


@router.get("/reviews", response_model=list[AdminReview])
async def my_reviews(
    user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    rows = await session.execute(
        select(Review, Place.name)
        .join(Place, Place.id == Review.place_id)
        .where(Review.user_id == user.id)
        .order_by(Review.created_at.desc())
        .limit(HISTORY)
    )
    return [AdminReview.model_validate(review_out(r) | {"place_name": name}) for r, name in rows]


async def _mine(session: AsyncSession, user: User, conversation_id: uuid.UUID) -> Conversation:
    conversation = await session.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(404, "Không tìm thấy cuộc trò chuyện")
    return conversation


@router.get("/conversations", response_model=list[ConversationItem])
async def conversations(
    user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    rows = await session.scalars(
        select(Conversation)
        .where(Conversation.user_id == user.id)
        .order_by(Conversation.updated_at.desc())
        .limit(HISTORY)
    )
    return [ConversationItem(id=c.id, title=c.title or "", updated_at=c.updated_at) for c in rows]


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
async def conversation(
    conversation_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    found = await _mine(session, user, conversation_id)
    return ConversationDetail(
        id=found.id,
        title=found.title or "",
        updated_at=found.updated_at,
        items=found.log,
        resumable=resumable(found),
    )


@router.delete("/conversations/{conversation_id}", status_code=204)
async def forget_conversation(
    conversation_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    await session.delete(await _mine(session, user, conversation_id))
    await session.commit()
    return Response(status_code=204)
