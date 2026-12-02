import { API, type Category, type Place } from "./api";
import type { LatLng } from "./geo";

export type Status = "open" | "closed_temp" | "closed_perm";
export type AdminPlace = Place & {
  status: Status;
  verified_at: string | null;
  edited_fields: string[];
};
export type ListState = "todo" | "no_hours" | "verified" | "all";
export type ListFilter = {
  area: string;
  category: "" | Category;
  state: ListState;
  q: string;
  offset: number;
};
export type Progress = {
  area: string;
  total: number;
  verified: number;
  with_hours: number;
  with_tags: number;
};
export type PlaceInput = Partial<{
  name: string;
  category: Category;
  address: string;
  opening_hours: string;
  location: LatLng;
  status: Status;
  tags: string[];
}>;

export const PAGE_SIZE = 50;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(token: string, path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`${API}/admin${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.detail;
    const message = typeof detail === "string" ? detail : `Dữ liệu không hợp lệ (${response.status})`;
    throw new ApiError(response.status, message);
  }
  return response.json();
}

export function listPlaces(token: string, filter: ListFilter) {
  const params = new URLSearchParams({
    state: filter.state,
    offset: String(filter.offset),
    limit: String(PAGE_SIZE),
  });
  if (filter.area) params.set("area", filter.area);
  if (filter.category) params.set("category", filter.category);
  if (filter.q) params.set("q", filter.q);
  return call<{ places: AdminPlace[]; total: number }>(token, `/places?${params}`);
}

export const getProgress = (token: string) => call<Progress[]>(token, "/progress");

export function savePlace(token: string, id: string | null, input: PlaceInput) {
  return id
    ? call<AdminPlace>(token, `/places/${id}`, "PATCH", input)
    : call<AdminPlace>(token, "/places", "POST", input);
}
