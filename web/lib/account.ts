/** Tài khoản, hồ sơ và điều khách tự kể về mình. Phiên đăng nhập và lời kể lưu trên máy. */
import { useSyncExternalStore } from "react";
import { API } from "./api.ts";
import type { Question } from "./questions.ts";
import type { Review } from "./reviews.ts";
import type { Group, Period } from "./top.ts";

export type Gender = "nam" | "nu" | "khac";
export type AgeGroup = "15_17" | "18_22" | "23_29" | "30_up";
export type Account = {
  id: string;
  /** Tự bật thì người khác mới xem được trang và theo dõi. */
  public: boolean;
  email: string;
  name: string;
  birth_year: number;
  gender: Gender | null;
  likes: string[];
  note: string | null;
  prefs: Prefs;
  /** false: tài khoản chỉ đăng nhập bằng Google. */
  has_password: boolean;
  /** Mã dùng cho /me/*: quán đã lưu và ghi chú đi theo tài khoản. */
  device: string;
  created_at: string;
};
export type ProfileInput = Pick<Account, "name" | "birth_year" | "gender" | "likes" | "note" | "prefs">;
export type RegisterInput = ProfileInput & { email: string; password: string; device: string | null };
/** Khách tự kể; mọi mục đều bỏ trống được. */
export type About = { age: AgeGroup | null; gender: Gender | null; likes: string[]; note: string | null; prefs?: Prefs };
/** Nhu cầu riêng, mọi mục đều bỏ trống được. */
export type Prefs = {
  budget: string | null;
  vehicle: string | null;
  company: string[];
  dishes: string | null;
  avoid: string | null;
  /** false: không xếp theo gu, không kể gì cho trợ lý. Chưa có là đang bật. */
  personal?: boolean;
};
export const EMPTY_PREFS: Prefs = { budget: null, vehicle: null, company: [], dishes: null, avoid: null };
export type Options = {
  min_age: number;
  genders: Record<Gender, string>;
  ages: Record<AgeGroup, string>;
  likes: Record<string, string>;
  budgets: Record<string, string>;
  vehicles: Record<string, string>;
  company: Record<string, string>;
  google_client_id: string | null;
};

export type MyReview = Review & { place_id: string; place_name: string; status: "pending" | "approved" | "rejected" };
export type ConversationItem = { id: string; title: string; updated_at: string };
export type SavedSearch = {
  area: { lat: number; lng: number; radius_m: number };
  criteria: import("./criteria.ts").Criteria;
  names: string[];
};
export type SavedTurn = {
  from: "me" | "bot";
  text: string;
  searches?: SavedSearch[];
  questions?: Question[];
  top?: { group: Group; period: Period; scope: string };
};
export type Conversation = ConversationItem & { items: SavedTurn[]; resumable: boolean };

type Signed = { token: string; account: Account };

const SESSION = "appfood.tk";
const ABOUT = "appfood.about";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((tell) => tell());

/** Giữ nguyên đối tượng khi chuỗi chưa đổi, để React không vẽ lại mãi. */
function stored<T>(key: string): () => T | null {
  let text: string | null = null;
  let value: T | null = null;
  return () => {
    if (typeof window === "undefined") return null;
    try {
      const now = localStorage.getItem(key);
      if (now !== text) [text, value] = [now, now ? (JSON.parse(now) as T) : null];
    } catch {
      return null;
    }
    return value;
  };
}

const readSession = stored<Signed>(SESSION);
const readAbout = stored<About>(ABOUT);

export function subscribe(tell: () => void) {
  listeners.add(tell);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(tell);
  };
}

function write(key: string, value: unknown) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
  changed();
}

export const currentAccount = (): Account | null => readSession()?.account ?? null;
export const useAccount = (): Account | null => useSyncExternalStore(subscribe, currentAccount, () => null);
export const signedOutHere = () => write(SESSION, null);

/** null: khách chưa trả lời. Đã bỏ qua thì là lời kể trống. */
export const guestAbout = (): About | null => readAbout();
export const useAbout = (): About | null => useSyncExternalStore(subscribe, guestAbout, () => null);
export const saveAbout = (about: About | null) => write(ABOUT, about);
export const EMPTY_ABOUT: About = { age: null, gender: null, likes: [], note: null };

export const authHeaders = (): Record<string, string> => {
  const token = readSession()?.token;
  return token ? { Authorization: `Bearer ${token}` } : {};
};

function message(detail: unknown, status: number): string {
  if (typeof detail === "string") return detail;
  // Lỗi kiểm tra dữ liệu của FastAPI: lấy câu đầu tiên.
  const first = Array.isArray(detail) ? (detail[0] as { msg?: string; loc?: string[] }) : null;
  if (first?.loc?.includes("email")) return "Email chưa đúng dạng.";
  if (first?.loc?.includes("password") || first?.loc?.includes("new")) return "Mật khẩu cần ít nhất 8 ký tự.";
  if (first?.loc?.includes("birth_year")) return "Năm sinh chưa đúng.";
  return first?.msg?.replace(/^Value error, /, "") ?? `Máy chủ báo lỗi ${status}`;
}

export class ApiError extends Error {
  status: number;
  constructor(text: string, status: number) {
    super(text);
    this.status = status;
  }
}

export async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const headers = authHeaders();
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error("Không kết nối được máy chủ.");
  }
  if (!response.ok) {
    // Phiên hết hạn hoặc bị thu hồi: bỏ khỏi máy. Sai mật khẩu lúc đăng nhập thì chưa có phiên.
    if (response.status === 401 && headers.Authorization) signedOutHere();
    throw new ApiError(message((await response.json().catch(() => null))?.detail, response.status), response.status);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const signIn = (signed: Signed) => write(SESSION, signed);

export const getOptions = () => call<Options>("/account/options");
export const register = async (input: RegisterInput) => signIn(await call<Signed>("/account/register", "POST", input));
export const login = async (email: string, password: string) =>
  signIn(await call<Signed>("/account/login", "POST", { email, password }));
/** Máy chủ trả 428 khi đây là lần đầu và cần năm sinh. */
export const googleSignIn = async (credential: string, birth_year: number | null, device: string | null) =>
  signIn(await call<Signed>("/account/google", "POST", { credential, birth_year, device }));
export async function logout(): Promise<void> {
  await call("/account/logout", "POST").catch(() => {});
  signedOutHere();
}
/** Kiểm tra phiên còn dùng được và lấy hồ sơ mới nhất. */
export async function refreshAccount(): Promise<Account | null> {
  const signed = readSession();
  if (!signed) return null;
  const account = await call<Account>("/account/me");
  signIn({ ...signed, account });
  return account;
}
export async function updateProfile(input: ProfileInput): Promise<void> {
  const account = await call<Account>("/account/me", "PUT", input);
  const signed = readSession();
  if (signed) signIn({ ...signed, account });
}
export async function setPublic(on: boolean): Promise<void> {
  const account = await call<Account>("/account/public", "PUT", { public: on });
  const signed = readSession();
  if (signed) signIn({ ...signed, account });
}
export const changePassword = async (current: string, next: string) =>
  signIn(await call<Signed>("/account/password", "POST", { current, new: next }));
export async function deleteAccount(proof: { password: string } | { credential: string }): Promise<void> {
  await call("/account/delete", "POST", proof);
  signedOutHere();
}
export const myReviews = () => call<MyReview[]>("/account/reviews");
export const myConversations = () => call<ConversationItem[]>("/account/conversations");
export const openConversation = (id: string) => call<Conversation>(`/account/conversations/${id}`);
export const removeConversation = (id: string) => call<void>(`/account/conversations/${id}`, "DELETE");
