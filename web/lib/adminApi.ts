import { API, type Category, type Place } from "./api";
import type { VerifySource } from "./field.ts";
import type { LatLng } from "./geo";
import type { Mention } from "./mentions";
import type { Review } from "./reviews";

export type Status = "open" | "closed_temp" | "closed_perm";
export type AutoCheck = {
  key: string;
  level: "ok" | "warn" | "fail" | "info";
  text: string;
};
export type AdminPlace = Place & {
  status: Status;
  edited_fields: string[];
  /** Máy tự kiểm bằng cách đối chiếu nguồn; không phải người đã kiểm. */
  auto_status?: "ok" | "review" | "conflict" | null;
  auto_score?: number | null;
  auto_checks?: AutoCheck[];
  auto_checked_at?: string | null;
};
export type ListState = "review" | "auto_ok" | "todo" | "no_hours" | "verified" | "all";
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
  auto_ok: number;
  auto_conflict: number;
};
export type PlaceInput = Partial<{
  name: string;
  category: Category;
  address: string;
  opening_hours: string;
  location: LatLng;
  status: Status;
  tags: string[];
  verify_source: VerifySource;
}>;

export const PAGE_SIZE = 50;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(
  token: string,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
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
    const message =
      typeof detail === "string"
        ? detail
        : `Dữ liệu không hợp lệ (${response.status})`;
    throw new ApiError(response.status, message);
  }
  return response.status === 204 ? (undefined as T) : response.json();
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
  return call<{ places: AdminPlace[]; total: number }>(
    token,
    `/places?${params}`,
  );
}

/** Quán quanh chỗ đang đứng; toạ độ đi trong thân yêu cầu. */
export const nearPlaces = (token: string, at: LatLng) =>
  call<{ places: AdminPlace[]; total: number }>(token, "/places/near", "POST", { lat: at.lat, lng: at.lng });

export const getProgress = (token: string) =>
  call<Progress[]>(token, "/progress");

export function savePlace(token: string, id: string | null, input: PlaceInput) {
  return id
    ? call<AdminPlace>(token, `/places/${id}`, "PATCH", input)
    : call<AdminPlace>(token, "/places", "POST", input);
}

export type LinkStatus = "pending" | "approved" | "rejected";
export type LinkMention = {
  place_id: string;
  place_name: string;
  category: Category;
  purposes: string[];
};
export type SocialLink = {
  id: string;
  platform: Mention["platform"];
  url: string;
  author: string | null;
  caption: string | null;
  posted_at: string | null;
  status: LinkStatus;
  submitted_by: "admin" | "public";
  created_at: string;
  mentions: LinkMention[];
};
export type Candidate = {
  id: string;
  name: string;
  category: Category;
  address: string | null;
};
export type Suggested = {
  name: string;
  area: string | null;
  category: Category;
  purposes: string[];
  candidates: Candidate[];
};

export const listLinks = (token: string, status: LinkStatus) =>
  call<{ links: SocialLink[]; total: number }>(
    token,
    `/links?status=${status}&limit=100`,
  );

export const addLink = (token: string, url: string) =>
  call<SocialLink>(token, "/links", "POST", { url });

export const analyzeLink = (token: string, id: string, caption: string) =>
  call<Suggested[]>(token, `/links/${id}/analyze`, "POST", { caption });

export const reviewLink = (
  token: string,
  id: string,
  body: {
    status: "approved" | "rejected";
    caption: string;
    mentions: { place_id: string; purposes: string[] }[];
  },
) => call<SocialLink>(token, `/links/${id}`, "PUT", body);

export type AdminReview = Review & {
  place_id: string;
  place_name: string;
  status: LinkStatus;
  /** Điều người duyệt nên để mắt tới. */
  signals: string[];
};

export const listReviews = (token: string, status: LinkStatus) =>
  call<{ reviews: AdminReview[]; total: number }>(
    token,
    `/reviews?status=${status}&limit=100`,
  );

export const reviewReview = (
  token: string,
  review: AdminReview,
  status: "approved" | "rejected",
) =>
  call<Review>(token, `/reviews/${review.id}`, "PUT", {
    status,
    // Người viết sửa giữa chừng thì máy chủ từ chối, để không duyệt nhầm bản chưa đọc.
    updated_at: review.updated_at ?? null,
  });

export async function setTeamMember(token: string, email: string, team: boolean) {
  const response = await fetch(`${API}/admin/reviews/team`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, team }),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.detail;
    throw new ApiError(response.status, typeof detail === "string" ? detail : "Email chưa đúng.");
  }
}

export async function getPendingPhoto(token: string, name: string) {
  const response = await fetch(`${API}/admin/reviews/photos/${name}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new ApiError(response.status, "Không tải được ảnh");
  return response.blob();
}

export type ReportKind = "place" | "review" | "person";
export type ReportedItem = {
  kind: ReportKind;
  target_id: string;
  /** Số mạng khác nhau đã báo. */
  people: number;
  since: string;
  reasons: Record<string, number>;
  notes: string[];
  title: string;
  place_name: string | null;
  detail: string | null;
  rating: number | null;
  photos: string[];
  state: string;
};
export type ReportAction = "close_temp" | "close_perm" | "remove_review" | "make_private";
export type AdminLog = { action: string; target_id: string | null; detail: Record<string, unknown> | null; at: string };

export const listReports = (token: string) => call<{ items: ReportedItem[]; total: number }>(token, "/reports");
export const resolveReport = (token: string, item: ReportedItem, status: "done" | "dismissed", action?: ReportAction) =>
  call<void>(token, "/reports", "PUT", { kind: item.kind, target_id: item.target_id, status, action: action ?? null });
export const listActions = (token: string) => call<AdminLog[]>(token, "/actions");

export type Metric = {
  key: string;
  label: string;
  /** null: chưa đủ dữ liệu để tính. */
  value: number | null;
  unit: string;
  target: number;
  at_most: boolean;
  required: boolean;
  detail: string;
};
export const getMetrics = (token: string, days: number) => call<Metric[]>(token, `/metrics?days=${days}`);

export type DataReport = {
  total: number;
  missing: Record<string, number>;
  checks: { key: string; label: string; count: number; places: { id: string; name: string; address: string | null; detail: string | null }[] }[];
};
export const getDataCheck = (token: string, area: string) => call<DataReport>(token, `/data-check?area=${encodeURIComponent(area)}`);

export type SameSpot = {
  id: string;
  name: string;
  address: string | null;
  category: string;
  meters: number;
  photo: string | null;
};
export type AdminSuggestion = {
  id: string;
  name: string;
  category: "restaurant" | "cafe" | "other";
  /** Loại do người dùng tự ghi khi chọn "Khác". */
  kind_note: string | null;
  /** Tick Tốt (true) / Không tốt (false) theo mã tiêu chí. */
  criteria: Record<string, boolean> | null;
  /** Loại khác: điều nơi này hợp với ai, người dùng tự ghi. */
  purpose_note: string | null;
  lat: number;
  lng: number;
  address: string | null;
  opening_hours: string | null;
  tags: string[];
  rating: number;
  text: string | null;
  photos: string[];
  author_name: string | null;
  /** Cách liên lạc người gửi để lại. */
  contact: string | null;
  status: LinkStatus;
  created_at: string;
  signals: string[];
  /** Quán đã có trên bản đồ, cùng tên, trong vòng 150 m. */
  similar: SameSpot[];
};

export const listSuggestions = (token: string, status: LinkStatus) =>
  call<AdminSuggestion[]>(token, `/suggestions?status=${status}&limit=100`);

/** same_as: quán này đã có trên bản đồ, bài đánh giá đi vào quán đó. */
export const decideSuggestion = (
  token: string,
  id: string,
  status: "approved" | "rejected",
  sameAs?: string,
  category?: string,
) => call<unknown>(token, `/suggestions/${id}`, "PUT", { status, same_as: sameAs ?? null, category: category ?? null });

export async function getSuggestionPhoto(token: string, name: string) {
  const response = await fetch(`${API}/admin/suggestions/photos/${name}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new ApiError(response.status, "Không tải được ảnh");
  return response.blob();
}
