import { API } from "./api";
import type { LatLng } from "./distance";
import { failure } from "./reviews";
import type { Mode, Route } from "./route";

export async function getRoute(start: LatLng, end: LatLng, mode: Mode, signal?: AbortSignal): Promise<Route> {
  const response = await fetch(`${API}/route`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ start, end: { lat: end.lat, lng: end.lng }, mode }),
    signal,
  });
  if (!response.ok) throw await failure(response, "Chưa tìm được đường, bạn thử lại nhé.");
  return response.json();
}
