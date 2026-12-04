import asyncio
import uuid
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select

from app.config import settings
from app.db import SessionLocal, engine
from app.jobs.import_osm import save, to_row
from app.main import app
from app.models import Interaction, Place, PlaceNote, User
from app.services import limits

# Giữa vịnh Bắc Bộ để không đụng dữ liệu thật.
LAT, LNG = 20.0, 107.5


def fake(n, lat, **tags):
    row = to_row({"type": "test", "id": n, "lat": lat, "lon": LNG, "tags": tags})
    row["source"] = "test"
    return row


async def cleanup():
    async with SessionLocal() as session:
        # Chỉ xoá quanh điểm kiểm thử, không đụng dữ liệu thật hay dữ liệu nhập tay.
        point = func.ST_GeogFromText(f"POINT({LNG} {LAT})")
        await session.execute(delete(Place).where(func.ST_DWithin(Place.geom, point, 20_000)))
        await session.commit()


async def seed():
    await cleanup()
    await save(
        [
            fake(1, LAT, amenity="cafe", name="Cà phê Mở", opening_hours="24/7"),
            fake(2, LAT + 0.001, amenity="cafe", name="Quán Không Rõ"),
            fake(3, LAT + 0.002, amenity="restaurant", name="Phở Đóng", opening_hours="Mo-Su off"),
            fake(4, LAT + 0.05, amenity="cafe", name="Cà phê Xa", opening_hours="24/7"),
        ]
    )
    await engine.dispose()


async def teardown():
    await cleanup()
    await engine.dispose()


@pytest.fixture(scope="module")
def client():
    asyncio.run(seed())
    with TestClient(app) as test_client:
        yield test_client
        test_client.portal.call(engine.dispose)
    asyncio.run(teardown())


PASSWORD = "mat-khau-thu-1"
YEAR = datetime.now().year


@pytest.fixture
def people(client, monkeypatch):
    # Mỗi test một khoá đếm riêng; tài khoản tạo ra bị xoá sau test.
    monkeypatch.setattr(limits, "_SECRET", uuid.uuid4().bytes)
    for name in ("signup_daily_limit_total", "login_daily_limit_total", "event_daily_limit_total"):
        monkeypatch.setattr(settings, name, 10**9)
    made: list[str] = []

    def register(**extra):
        email = f"{uuid.uuid4().hex}@example.com"
        body = {"email": email, "password": PASSWORD, "name": "Thử", "birth_year": YEAR - 20}
        response = client.post("/account/register", json=body | extra)
        if response.status_code == 201:
            made.append(email)
        return response

    register.made = made
    yield register

    async def remove():
        async with SessionLocal() as session:
            users = list(await session.scalars(select(User).where(User.email.in_(made))))
            for user in users:
                for table in (Interaction, PlaceNote):
                    await session.execute(delete(table).where(table.user_hash == user.device_hash))
            await session.execute(delete(User).where(User.email.in_(made)))
            await session.commit()

    client.portal.call(remove)


def signed(response) -> dict:
    return {"Authorization": f"Bearer {response.json()['token']}"}
