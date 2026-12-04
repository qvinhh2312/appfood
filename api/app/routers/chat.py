import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import anthropic
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.loop import AgentError, Turn, run_turn
from app.agent.prompt import PROMPT_VERSION
from app.agent.refs import Refs
from app.config import settings
from app.db import SessionLocal, get_session
from app.models import Conversation, Message, Place, User
from app.people import age_group, age_of, describe
from app.routers.places import columns, to_out
from app.schemas import ChatRequest, RankedResult
from app.services import identity, limits, recommend, searchlog
from app.services.accounts import optional_user
from app.services.opening_hours import DAYS, VN_TZ, week_minute

router = APIRouter(prefix="/chat", tags=["chat"])
log = logging.getLogger("appfood.chat")

MAX_TURNS = 20  # cuộc dài hơn thì tốn token, mở cuộc mới
RETENTION = timedelta(days=180)
OPENROUTER_URL = "https://openrouter.ai/api"


@lru_cache
def _anthropic() -> anthropic.AsyncAnthropic:
    if settings.openrouter_api_key:
        # Đã truyền auth_token thì SDK không đọc ANTHROPIC_API_KEY của máy, nên key đó không
        # bị gửi sang bên thứ ba.
        return anthropic.AsyncAnthropic(
            base_url=OPENROUTER_URL,
            auth_token=settings.openrouter_api_key,
            timeout=60,
        )
    return anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key, timeout=60)


def get_optional_client() -> anthropic.AsyncAnthropic | None:
    """Cho việc phụ: chưa có key thì bỏ qua, không báo lỗi."""
    return _anthropic() if settings.chat_enabled else None


def get_client() -> anthropic.AsyncAnthropic:
    if not settings.chat_enabled:
        raise HTTPException(503, "Chat chưa bật: máy chủ chưa có API key")
    return _anthropic()


async def get_redis():
    redis = limits.create_redis()
    try:
        yield redis
    finally:
        await redis.aclose()


@router.get("/status")
async def status():
    return {
        "enabled": settings.chat_enabled,
        "via": "OpenRouter" if settings.openrouter_api_key else None,
    }


def _about(request: ChatRequest, user: User | None) -> str | None:
    """Người đã đăng nhập: theo hồ sơ. Khách: theo điều họ vừa tự kể. Tắt gợi ý theo gu thì thôi."""
    if user and (user.prefs or {}).get("personal") is False:
        return None
    if user:
        return describe(
            age_group(age_of(user.birth_year)), user.gender, user.likes, user.note, user.prefs
        )
    if (about := request.about) and about.prefs.personal:
        return describe(about.age, about.gender, about.likes, about.note, about.prefs.model_dump())
    return None


def _user_message(request: ChatRequest, user: User | None = None, cards: str | None = None) -> dict:
    now = datetime.now(VN_TZ)
    context = [
        f"Giờ Hà Nội: {DAYS[now.weekday()]} {now:%H:%M %d/%m/%Y}",
        f"Bán kính vùng ghim: {request.area.radius_m} m",
    ]
    if about := _about(request, user):
        context.append(f"Về người hỏi (họ tự khai): {about}")
    if request.pinned:
        context.append(
            f"Người dùng đã tự ghim vị trí và chọn bán kính ở {request.pinned}. "
            "Không gọi set_area cho chỗ này nữa."
        )
    if request.criteria:
        context.append(f"Bảng tick hiện tại: {request.criteria.model_dump_json()}")
    if request.partial:
        context.append(
            "Tin này trả lời các câu bạn vừa hỏi, mới một phần: tìm ngay với điều đã có, "
            "xếp theo điểm đánh giá."
        )
    elif request.answering:
        context.append("Tin này trả lời các câu bạn vừa hỏi.")
    if cards:
        context.append(cards)
    return {
        "role": "user",
        "content": [
            {"type": "text", "text": "<boi_canh>\n" + "\n".join(context) + "\n</boi_canh>"},
            {"type": "text", "text": request.message},
        ],
    }


async def _cards(session: AsyncSession, request: ChatRequest, refs: Refs) -> str | None:
    """Dòng bối cảnh về những nơi thẻ vừa bày. Dữ liệu lấy từ database, không tin chữ máy gửi."""
    if not request.shown:
        return None
    rows = await session.execute(select(*columns(week_minute())).where(Place.id.in_(request.shown)))
    found = {p.id: p for p in map(to_out, rows)}
    lines = []
    for place_id in request.shown:
        if place := found.get(place_id):
            ref = refs.add(str(place.id), place.name)
            now = {True: "đang mở theo giờ ghi", False: "đang đóng theo giờ ghi", None: "chưa rõ"}
            checked = "đã có người kiểm" if place.verified_at else "chưa ai kiểm"
            lines.append(
                f"[[{ref}]] loại {place.category}; giờ ghi: {place.opening_hours or 'không có'}; "
                f"lúc này: {now[place.is_open]}; {checked}; địa chỉ: {place.address or 'chưa có'}"
            )
    if not lines:
        return None
    head = "Thẻ trên màn hình vừa liệt kê các nơi sau (câu 'nó', 'chỗ đó' thường là nơi đầu):"
    return "\n".join([head, *lines])


async def _load(session: AsyncSession, conversation_id: uuid.UUID | None, user: User | None = None):
    """Trả về (cuộc trò chuyện, lịch sử). Cuộc không nối tiếp được thì mở cuộc mới."""
    if conversation_id:
        conversation = await session.get(Conversation, conversation_id)
        # Cuộc có chủ thì chỉ chủ hỏi tiếp được.
        if (
            conversation
            and conversation.user_id in (None, user.id if user else None)
            and resumable(conversation)
        ):
            rows = await session.scalars(
                select(Message)
                .where(Message.conversation_id == conversation.id)
                .order_by(Message.seq)
            )
            return conversation, [{"role": m.role, "content": m.content} for m in rows]
    return (
        Conversation(
            id=uuid.uuid4(),
            prompt_version=PROMPT_VERSION,
            user_id=user.id if user else None,
            log=[],
            refs=[],
            turns=0,
            input_tokens=0,
            output_tokens=0,
            cache_read_tokens=0,
            cache_write_tokens=0,
            cost_usd=0,
        ),
        [],
    )


def resumable(conversation: Conversation) -> bool:
    return conversation.prompt_version == PROMPT_VERSION and conversation.turns < MAX_TURNS


def _shown(request: ChatRequest, events: list[dict]) -> list[dict]:
    """Những gì người dùng thấy trong một lượt, đủ để mở lại cuộc cũ."""
    reply: dict = {"from": "bot", "text": "".join(e["text"] for e in events if e["type"] == "text")}
    searches = [
        {
            # Làm tròn khoảng 100 m: đủ để tìm lại, không giữ vị trí chính xác.
            "area": {
                "lat": round(request.area.lat, 3),
                "lng": round(request.area.lng, 3),
                "radius_m": request.area.radius_m,
            },
            "criteria": e["result"]["criteria"],
            "names": [m["place"]["name"] for m in e["result"]["matches"]],
        }
        for e in events
        if e["type"] == "places"
    ]
    if searches:
        reply["searches"] = searches
    for e in events:
        if e["type"] == "questions":
            reply["questions"] = e["questions"]
        elif e["type"] == "top":
            reply["top"] = {k: e[k] for k in ("group", "period", "scope")}
    return [{"from": "me", "text": request.message}, reply]


async def _save(session, conversation: Conversation, history: list, turn: Turn, refs: Refs):
    await session.execute(
        delete(Conversation).where(Conversation.updated_at < datetime.now(UTC) - RETENTION)
    )
    conversation.refs = refs.entries
    conversation.turns += 1
    conversation.input_tokens += turn.usage.input
    conversation.output_tokens += turn.usage.output
    conversation.cache_read_tokens += turn.usage.cache_read
    conversation.cache_write_tokens += turn.usage.cache_write
    conversation.cost_usd += turn.usage.cost_usd
    conversation.updated_at = func.now()
    session.add(conversation)
    await session.flush()
    # Khoá chính (conversation_id, seq) chặn hai lượt song song ghi chồng lên nhau.
    session.add_all(
        Message(conversation_id=conversation.id, seq=len(history) + i, **message)
        for i, message in enumerate(turn.messages)
    )
    await session.commit()


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


@router.post("")
async def chat(
    body: ChatRequest,
    request: Request,
    client: anthropic.AsyncAnthropic = Depends(get_client),
    redis: Redis = Depends(get_redis),
    user: User | None = Depends(optional_user),
):
    try:
        reason = await limits.take_chat_quota(redis, identity.client_ip(request))
    except RedisError as error:  # không đếm được thì không gọi LLM
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Chat tạm thời không dùng được") from error
    if reason:
        raise HTTPException(429, reason)

    async def events():
        try:
            async with SessionLocal() as session:
                conversation, history = await _load(session, body.conversation_id, user)
                refs = Refs(conversation.refs)
                turn = Turn(messages=[_user_message(body, user, await _cards(session, body, refs))])
                shown: list[dict] = []
                yield _sse({"type": "conversation", "id": str(conversation.id)})
                taste = await recommend.load(session, body.device, body.personal)
                async for event in run_turn(
                    client,
                    session,
                    history,
                    turn,
                    body.area,
                    refs,
                    body.pinned,
                    taste,
                    answering=body.answering,
                    partial=body.partial,
                ):
                    if event["type"] == "places":
                        result = RankedResult.model_validate(event["result"])
                        found = await searchlog.ranked("chat", result, body.area, body.device)
                        event["result"]["search_id"] = str(found) if found else None
                    shown.append(event)
                    yield _sse(event)
                if conversation.user_id:
                    conversation.title = conversation.title or body.message[:80]
                    conversation.log = [*conversation.log, *_shown(body, shown)]
                await _save(session, conversation, history, turn, refs)
            log.info(
                "chat tokens in=%d out=%d cache_read=%d cost=%.6f USD",
                turn.usage.input,
                turn.usage.output,
                turn.usage.cache_read,
                turn.usage.cost_usd,
            )
            yield _sse({"type": "done"})
        except AgentError as error:
            yield _sse({"type": "error", "message": str(error)})
        except anthropic.RateLimitError:
            yield _sse(
                {
                    "type": "error",
                    "message": "Mình đang bị hỏi dồn quá, đợi vài phút rồi nhắn lại nha.",
                }
            )
        except anthropic.APIStatusError as error:
            log.error("Claude API %s: %s", error.status_code, error.message)
            yield _sse(
                {"type": "error", "message": "Mình đang trục trặc chút, bạn thử lại sau nha."}
            )
        except anthropic.APIConnectionError:
            yield _sse({"type": "error", "message": "Mình chưa kết nối được, bạn thử lại nha."})
        except Exception:
            log.exception("Lỗi chat")
            yield _sse(
                {"type": "error", "message": "Có gì đó trục trặc, bạn nhắn lại giúp mình nha."}
            )

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.delete("/{conversation_id}", status_code=204)
async def delete_conversation(
    conversation_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User | None = Depends(optional_user),
):
    # Cuộc của khách: mã ngẫu nhiên chỉ người tạo biết. Cuộc có chủ: chỉ chủ xoá được.
    owner = Conversation.user_id.is_(None)
    if user:
        owner = owner | (Conversation.user_id == user.id)
    await session.execute(delete(Conversation).where(Conversation.id == conversation_id, owner))
    await session.commit()
    return Response(status_code=204)
