"""Danh sách quán đặt tên và link chia sẻ.

Danh sách mặc định riêng tư. Bật chia sẻ thì ai có link đều xem được tên danh sách, tên chủ và
các quán, không cần đăng nhập. Ghi chú, "không hợp" và lượt xem không đi kèm.
"""

import secrets
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import ListItem, Place, PlaceList, User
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

MAX_LISTS = 20
MAX_PLACES = 200
TOKEN_BYTES = 16


def _contents(found: PlaceList):
    """Câu chọn (quán, lúc thêm) của một danh sách."""
    return select(ListItem.place_id, ListItem.added_at.label("at")).where(
        ListItem.list_id == found.id
    )


async def _places(session: AsyncSession, found: PlaceList) -> list[PlaceOut]:
    inside = _contents(found).subquery()
    rows = await session.execute(
        select(*columns(week_minute()))
        .join(inside, inside.c.place_id == Place.id)
        .order_by(inside.c.at.desc(), Place.id)
        .limit(MAX_PLACES)
    )
    return [to_out(row) for row in rows]


async def _out(
    session: AsyncSession, found: PlaceList, place_id: uuid.UUID | None = None
) -> ListOut:
    inside = _contents(found).subquery()
    count, has = (
        await session.execute(
            select(func.count(), func.count().filter(inside.c.place_id == place_id)).select_from(
                inside
            )
        )
    ).one()
    return ListOut(
        id=found.id,
        name=found.name,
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
    rows = await session.execute(
        select(PlaceList.id, PlaceList.name).where(PlaceList.user_id == user.id)
    )
    taken = {other.casefold() for found, other in rows if found != but}
    if name.casefold() in taken:
        raise HTTPException(409, "Bạn đã có danh sách tên này.")


@router.get("/me/lists", response_model=list[ListOut])
async def mine(
    place_id: uuid.UUID | None = Query(None),
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    """Danh sách tự đặt, theo thứ tự tạo."""
    found = await session.scalars(
        select(PlaceList)
        .where(PlaceList.user_id == user.id)
        .order_by(PlaceList.created_at, PlaceList.id)
    )
    return [await _out(session, one, place_id) for one in found]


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
        select(func.count()).select_from(PlaceList).where(PlaceList.user_id == user.id)
    )
    if owned >= MAX_LISTS:
        raise HTTPException(422, f"Mỗi tài khoản được {MAX_LISTS} danh sách.")
    made = PlaceList(id=uuid.uuid4(), user_id=user.id, name=body.name)
    session.add(made)
    await session.commit()
    return ListOut(id=made.id, name=made.name, count=0, share=None)


@router.get("/me/lists/{list_id}", response_model=ListDetail)
async def read(
    list_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    found = await _mine(session, list_id, user)
    summary = await _out(session, found)
    places = await _places(session, found)
    when = dict((await session.execute(_contents(found))).all())
    return ListDetail(
        **summary.model_dump(), places=places, added={p.id: when[p.id] for p in places}
    )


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
        await _free_name(session, user, body.name, but=found.id)
        found.name = body.name
    if body.shared is False:
        found.share_token = None
    elif body.shared and found.share_token is None:
        found.share_token = secrets.token_urlsafe(TOKEN_BYTES)
    summary = await _out(session, found)
    await session.commit()
    return summary


@router.delete("/me/lists/{list_id}", status_code=204)
async def remove(
    list_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    found = await _mine(session, list_id, user)
    await session.delete(found)
    await session.commit()
    return Response(status_code=204)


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
    await _mine(session, list_id, user)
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
    await _mine(session, list_id, user)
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
        name=found.name,
        owner=owner.name,
        person_id=owner.id if owner.public else None,
        mine=bool(viewer and viewer.id == owner.id),
        places=await _places(session, found),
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
