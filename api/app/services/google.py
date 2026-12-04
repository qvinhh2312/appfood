"""Kiểm ID token của Google Sign-In bằng điểm kiểm token của Google."""

import time

import httpx

from app.config import settings

TOKENINFO = "https://oauth2.googleapis.com/tokeninfo"
ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


class GoogleError(Exception):
    pass


async def verify(credential: str) -> dict:
    """Trả về sub, email, name của người đã đăng nhập đúng vào app này."""
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(TOKENINFO, params={"id_token": credential})
    except httpx.HTTPError as error:
        raise GoogleError("Chưa hỏi được Google, bạn thử lại sau.") from error
    if response.status_code != 200:
        raise GoogleError("Google không xác nhận được lần đăng nhập này.")
    claims = response.json()
    if (
        claims.get("aud") != settings.google_client_id
        or claims.get("iss") not in ISSUERS
        or int(claims.get("exp", 0)) < time.time()
        or claims.get("email_verified") not in (True, "true")
        or not claims.get("sub")
    ):
        raise GoogleError("Google không xác nhận được lần đăng nhập này.")
    return {
        "sub": claims["sub"],
        "email": claims["email"].lower(),
        "name": (claims.get("name") or claims["email"].split("@")[0]).strip()[:40],
    }
