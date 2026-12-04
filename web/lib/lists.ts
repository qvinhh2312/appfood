/** Danh sách quán đặt tên và link chia sẻ. */
import { call } from "./account.ts";
import type { Place } from "./api.ts";

export type PlaceList = {
  id: string;
  name: string;
  count: number;
  /** Mã trong link; null là đang riêng tư. */
  share: string | null;
  /** Quán đang hỏi đã nằm trong danh sách. */
  has: boolean;
};
export type ListDetail = PlaceList & { places: Place[]; added?: Record<string, string> };
export type SharedList = { name: string; owner: string; person_id: string | null; mine: boolean; places: Place[] };

/** Đang xem danh sách nào: của mình (theo mã danh sách) hay theo link người khác gửi. */
export type ListRef = { id: string } | { token: string };
export type ListView = { name: string; owner: string | null; personId: string | null; mine: PlaceList | null; own: boolean; places: Place[]; added?: Record<string, string> };

const one = (id: string) => `/me/lists/${encodeURIComponent(id)}`;
const sharedPath = (token: string) => `/lists/${encodeURIComponent(token)}`;

export const myLists = (placeId?: string) => call<PlaceList[]>(`/me/lists${placeId ? `?place_id=${encodeURIComponent(placeId)}` : ""}`);
export const createList = (name: string) => call<PlaceList>("/me/lists", "POST", { name });
export const changeList = (id: string, change: { name?: string; shared?: boolean }) => call<PlaceList>(one(id), "PUT", change);
export const deleteList = (id: string) => call<void>(one(id), "DELETE");
export const setInList = (id: string, placeId: string, on: boolean) =>
  on ? call<void>(`${one(id)}/items`, "POST", { place_id: placeId }) : call<void>(`${one(id)}/items/${encodeURIComponent(placeId)}`, "DELETE");

export async function viewList(ref: ListRef): Promise<ListView> {
  if ("id" in ref) {
    const found = await call<ListDetail>(one(ref.id));
    return { name: found.name, owner: null, personId: null, mine: found, own: true, places: found.places, added: found.added };
  }
  const found = await call<SharedList>(sharedPath(ref.token));
  return { name: found.name, owner: found.owner, personId: found.person_id, mine: null, own: found.mine, places: found.places };
}

/** "14:05, 05/12/2026" theo giờ Hà Nội. */
export const whenLabel = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });

export const shareUrl = (origin: string, token: string) => `${origin}/?ds=${encodeURIComponent(token)}`;
