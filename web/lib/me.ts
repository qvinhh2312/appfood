/** Gu của bạn: chỉ ghi nhớ khi bạn đồng ý. Khách dùng một mã ngẫu nhiên của máy; đăng nhập thì dùng
    mã của tài khoản, để quán đã lưu đi theo bạn. */
import { useSyncExternalStore } from "react";
import { currentAccount, guestAbout, subscribe } from "./account.ts";
import { API, type Place } from "./api.ts";

const KEY = "appfood.gu";
const listeners = new Set<() => void>();

export function deviceId(): string | null {
  if (typeof window === "undefined") return null;
  return currentAccount()?.device ?? guestDevice();
}

export function guestDevice(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Mã gửi kèm lúc tìm và hỏi để xếp theo gu. Khách đã tắt thì không gửi; tài khoản tắt thì máy chủ
    tự bỏ qua, vẫn gửi để lượt tìm được đếm đúng người. */
export function tasteDevice(): string | null {
  if (!currentAccount() && guestAbout()?.prefs?.personal === false) return null;
  return deviceId();
}

/** randomUUID chỉ có trên HTTPS hoặc localhost; mở qua địa chỉ mạng nội bộ thì tự ghép. */
function uuid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const hex = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b, i) => (i === 6 ? (b & 0x0f) | 0x40 : i === 8 ? (b & 0x3f) | 0x80 : b).toString(16).padStart(2, "0"))
    .join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

const changed = () => listeners.forEach((tell) => tell());

export function remember(): void {
  localStorage.setItem(KEY, guestDevice() ?? uuid());
  changed();
}

/** Mã của khách đã chuyển sang tài khoản thì bỏ khỏi máy, để đăng xuất xong không còn thấy. */
export function dropGuestDevice(): void {
  localStorage.removeItem(KEY);
  changed();
}

export function useDevice(): string | null {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      const stop = subscribe(tell);
      return () => {
        listeners.delete(tell);
        stop();
      };
    },
    deviceId,
    () => null,
  );
}

export type Action = "view" | "directions" | "save" | "hide" | "rated" | "been";
export type Profile = {
  saved: Place[];
  /** Quán đã đi. */
  been: Place[];
  /** Có ghi chú mà chưa lưu. */
  noted: Place[];
  notes: Record<string, string>;
  hidden: Place[];
  likes: string[];
  known: number;
};

async function post(path: string, body: unknown): Promise<Response> {
  const response = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.detail;
    throw new Error(typeof detail === "string" ? detail : `Máy chủ báo lỗi ${response.status}`);
  }
  return response;
}

/** Chưa đồng ý ghi nhớ thì không gửi gì. */
export async function record(placeId: string, kind: Action, on = true, value?: number): Promise<void> {
  const device = deviceId();
  if (device) await post("/me/events", { device, place_id: placeId, kind, on, value });
}

export const getProfile = async (device: string): Promise<Profile> => (await post("/me/profile", { device })).json();

/** Ghi chú riêng cho một quán; để trống là xoá. */
export async function saveNote(placeId: string, note: string): Promise<void> {
  const device = deviceId();
  if (device) await post("/me/note", { device, place_id: placeId, note });
}

/** Xoá trên máy chủ trước; xoá được mới bỏ mã trên máy. */
export async function forget(): Promise<void> {
  const device = deviceId();
  if (device) await post("/me/forget", { device });
  if (!currentAccount()) dropGuestDevice();
}

/** Xoá dấu mở xem, chỉ đường, chấm sao và lượt tìm; quán đã đánh dấu và ghi chú ở lại. */
export async function forgetHistory(): Promise<void> {
  const device = deviceId();
  if (device) await post("/me/forget", { device, history_only: true });
}
