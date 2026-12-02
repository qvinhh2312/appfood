from fastapi import APIRouter, HTTPException, Query

from app.schemas import AddressSuggestion, LatLng, ReverseResult
from app.services import geocoding

router = APIRouter(prefix="/geocode", tags=["geocode"])


@router.get("/reverse", response_model=ReverseResult)
async def reverse(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180)):
    return ReverseResult(address=await geocoding.reverse(lat, lng))


@router.get("/search", response_model=list[AddressSuggestion])
async def search(
    q: str = Query(min_length=2, max_length=100),
    lat: float = Query(21.03, ge=-90, le=90),
    lng: float = Query(105.82, ge=-180, le=180),
):
    return await geocoding.search_address(q, lat, lng)


@router.get("/location", response_model=LatLng)
async def location(ref: str = Query(max_length=500)):
    found = await geocoding.address_location(ref)
    if found is None:
        raise HTTPException(404, "Không tìm thấy vị trí")
    return LatLng(lat=found[0], lng=found[1])
