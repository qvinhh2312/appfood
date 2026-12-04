"""Danh sách quán đặt tên và link chia sẻ.

Danh sách mặc định riêng tư. Bật chia sẻ thì ai có link đều xem được tên danh sách, tên chủ và
các quán, không cần đăng nhập. Ghi chú, "không hợp" và lượt xem không đi kèm.
"""

import secrets
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Interaction, ListItem, Place, PlaceList, User
from app.routers import reports
from app.routers.chat import get_redis
from app.routers.me import _quota
from app.routers.places import columns, to_out
from app.schemas import (
    ListCreate,
    ListDetail,
    ListEntry,
    ListOut,
    ListUpdate,
    PlaceOut,
    ReportRequest,
    SharedList,
)
from app.services import blocks
from app.services.accounts import current_user, optional_user
from app.services.opening_hours import week_minute

router = APIRouter(tags=["lists"])

DEFAULTS = {"want": ("Muốn đi", "save"), "been": ("Đã đi", "been")}  # tên, loại đánh dấu
MAX_LISTS = 20
MAX_PLACES = 200
TOKEN_BYTES = 16


def title(found: PlaceList) -> str:
    return found.name if found.kind == "custom" else DEFAULTS[found.kind][0]


def _contents(found: PlaceList, owner: User):
    """Câu chọn (quán, lúc thêm) của một danh sách."""
    if found.kind == "custom":
        return select(ListItem.place_id, ListItem.added_at.label("at")).where(
            ListItem.list_id == found.id
        )
    return select(Interaction.place_id, Interaction.updated_at.label("at")).where(
        Interaction.user_hash == owner.device_hash, Interaction.kind == DEFAULTS[found.kind][1]
    )


async def _places(session: AsyncSession, found: PlaceList, owner: User) -> list[PlaceOut]:
    inside = _contents(found, owner).subquery()
    rows = await session.execute(
        select(*columns(week_minute()))
        .join(inside, inside.c.place_id == Place.id)
        .order_by(inside.c.at.desc(), Place.id)
        .limit(MAX_PLACES)
    )
    return [to_out(row) for row in rows]


async def _out(
    session: AsyncSession, found: PlaceList, owner: User, place_id: uuid.UUID | None = None
) -> ListOut:
    inside = _contents(found, owner).subquery()
    count, has = (
        await session.execute(
            select(func.count(), func.count().filter(inside.c.place_id == place_id)).select_from(
                inside
            )
        )
    ).one()
    return ListOut(
        id=found.id,
        kind=found.kind,
        name=title(found),
        count=count,
        share=found.share_token,
        has=bool(place_id and has),
    )


async def _mine(session: AsyncSession, list_id: uuid.UUID, user: User) -> PlaceList:
    found = await session.get(PlaceList, list_id, with_for_update=True)
    if found is None or found.user_id != user.id:
        raise HTTPException(404, "Không tìm thấy danh sách")
    return found


async def _free_name(session: AsyncSession, user: User, name: str, but: uuid.UUID | None = None):
    taken = {label.casefold() for label, _ in DEFAULTS.values()}
    rows = await session.execute(
        select(PlaceList.id, PlaceList.name).where(
            PlaceList.user_id == user.id, PlaceList.kind == "custom"
        )
    )
    taken |= {other.casefold() for found, other in rows if found != but}
    if name.casefold() in taken:
        raise HTTPException(409, "Bạn đã có danh sách tên này.")


@router.get("/me/lists", response_model=list[ListOut])
async def mine(
    place_id: uuid.UUID | None = Query(None),
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    """Hai danh sách mặc định đứng trước, rồi tới danh sách tự đặt theo thứ tự tạo."""
    for kind in DEFAULTS:
        await session.execute(
            insert(PlaceList).values(user_id=user.id, kind=kind).on_conflict_do_nothing()
        )
    await session.commit()
    found = list(
        await session.scalars(
            select(PlaceList)
            .where(PlaceList.user_id == user.id)
            .order_by(PlaceList.created_at, PlaceList.id)
        )
    )
    order = [*DEFAULTS, "custom"]
    found.sort(key=lambda one: order.index(one.kind))  # sort ổn định: giữ thứ tự tạo
    return [await _out(session, one, user, place_id) for one in found]


@router.post("/me/lists", response_model=ListOut, status_code=201)
async def create(
    body: ListCreate,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    await _quota(redis, request)
    await session.get(User, user.id, with_for_update=True)  # hai lần bấm không vượt trần
    await _free_name(session, user, body.name)
    owned = await session.scalar(
        select(func.count())
        .select_from(PlaceList)
        .where(PlaceList.user_id == user.id, PlaceList.kind == "custom")
    )
    if owned >= MAX_LISTS:
        raise HTTPException(422, f"Mỗi tài khoản được {MAX_LISTS} danh sách tự đặt.")
    made = PlaceList(id=uuid.uuid4(), user_id=user.id, kind="custom", name=body.name)
    session.add(made)
    await session.commit()
    return ListOut(id=made.id, kind="custom", name=made.name, count=0, share=None)


@router.get("/me/lists/{list_id}", response_model=ListDetail)
async def read(
    list_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    found = await _mine(session, list_id, user)
    summary = await _out(session, found, user)
    return ListDetail(**summary.model_dump(), places=await _places(session, found, user))


@router.put("/me/lists/{list_id}", response_model=ListOut)
async def change(
    list_id: uuid.UUID,
    body: ListUpdate,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    await _quota(redis, request)
    found = await _mine(session, list_id, user)
    if body.name is not None:
        if found.kind != "custom":
            raise HTTPException(422, "Danh sách mặc định không đổi tên được.")
        await _free_name(session, user, body.name, but=found.id)
        found.name = body.name
    if body.shared is False:
        found.share_token = None
    elif body.shared and found.share_token is None:
        found.share_token = secrets.token_urlsafe(TOKEN_BYTES)
    summary = await _out(session, found, user)
    await session.commit()
    return summary


@router.delete("/me/lists/{list_id}", status_code=204)
async def remove(
    list_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    found = await _mine(session, list_id, user)
    if found.kind != "custom":
        raise HTTPException(422, "Danh sách mặc định không xoá được.")
    await session.delete(found)
    await session.commit()
    return Response(status_code=204)


async def _editable(session: AsyncSession, list_id: uuid.UUID, user: User) -> PlaceList:
    found = await _mine(session, list_id, user)
    if found.kind != "custom":
        raise HTTPException(422, "Dùng nút Muốn đi hoặc Đã đi cho danh sách này.")
    return found


@router.post("/me/lists/{list_id}/items", status_code=204)
async def add(
    list_id: uuid.UUID,
    body: ListEntry,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    await _quota(redis, request)
    await _editable(session, list_id, user)
    if await session.get(Place, body.place_id) is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    held = await session.get(ListItem, (list_id, body.place_id))
    if held is None:
        count = await session.scalar(
            select(func.count()).select_from(ListItem).where(ListItem.list_id == list_id)
        )
        if count >= MAX_PLACES:
            raise HTTPException(422, f"Mỗi danh sách chứa được {MAX_PLACES} quán.")
        session.add(ListItem(list_id=list_id, place_id=body.place_id))
        await session.commit()
    return Response(status_code=204)


@router.delete("/me/lists/{list_id}/items/{place_id}", status_code=204)
async def drop(
    list_id: uuid.UUID,
    place_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    await _editable(session, list_id, user)
    await session.execute(
        delete(ListItem).where(ListItem.list_id == list_id, ListItem.place_id == place_id)
    )
    await session.commit()
    return Response(status_code=204)


async def _shared(session: AsyncSession, token: str, viewer: User | None) -> tuple[PlaceList, User]:
    found = await session.scalar(select(PlaceList).where(PlaceList.share_token == token))
    owner = found and await session.get(User, found.user_id)
    if owner is None or owner.id in await blocks.apart(session, viewer):
        raise HTTPException(404, "Link này không còn xem được")
    return found, owner


@router.get("/lists/{token}", response_model=SharedList)
async def shared(
    token: str,
    viewer: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    found, owner = await _shared(session, token, viewer)
    return SharedList(
        name=title(found),
        owner=owner.name,
        person_id=owner.id if owner.public else None,
        mine=bool(viewer and viewer.id == owner.id),
        places=await _places(session, found, owner),
    )


@router.post("/lists/{token}/report", status_code=202)
async def report(
    token: str,
    body: ReportRequest,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    """Báo cáo danh sách là báo cáo người chia sẻ nó, kể cả khi họ để hồ sơ kín."""
    ip = await reports._quota(redis, request)
    _, owner = await _shared(session, token, user)
    if owner.id == user.id:
        raise HTTPException(422, "Đây là danh sách của bạn.")
    await reports._file(session, "person", owner.id, body, user, ip)
    return {"ok": True}
