/** Đánh giá kèm ảnh. */
import { authHeaders, signedOutHere } from "./account";
import { API } from "./api";
import type { LatLng } from "./distance";
import { ticksToForm } from "./reviewRules";

export { INVITE_KEY, inviteUrl, isPriceGroup, rated, ticksToForm } from "./reviewRules";

export const MAX_PHOTOS = 4;
const MAX_SIDE = 1600;

export type Review = {
  id: string;
  rating: number;
  text: string | null;
  author_name: string | null;
  tags: string[];
  photos: string[];
  verified: boolean;
  created_at: string;
  /** Chỉ có khi người viết để hồ sơ công khai. */
  author_id?: string | null;
  /** Mã tiêu chí: true là Tốt, false là Không tốt. Không có khoá là không để ý. */
  criteria?: Record<string, boolean>;
  /** Đánh giá của đội khảo sát. */
  team?: boolean;
  updated_at?: string | null;
  /** Do chính bạn viết. */
  mine?: boolean;
  /** Số người thấy hữu ích, và bạn có trong đó không. */
  helpful?: number;
  helped?: boolean;
};

export type MyReview = Review & { status: "pending" | "approved" | "rejected" };

export type Criterion = { code: string; group: string; label: string; hint: string; tag: string | null };
export type CriteriaSet = { category: string; version: number; criteria: Criterion[] };

export type PlaceProfile = {
  reviews: number;
  criteria: { code: string; group: string; label: string; good: number; bad: number; share: number }[];
  paid: { key: string; label: string; count: number }[];
  /** Số đánh giá ở 1 tới 5 sao. */
  stars?: number[];
};

export type ReviewInput = {
  rating: number;
  text: string;
  author: string;
  tags: string[];
  photos: Blob[];
  /** Chỉ gửi khi người dùng bảo đang ở quán; máy chủ so khoảng cách rồi bỏ, không lưu. */
  at: LatLng | null;
  criteria?: Record<string, boolean>;
  /** Khi sửa: ảnh cũ muốn bỏ. */
  drop?: string[];
};

export async function setHelpful(reviewId: string, on: boolean): Promise<void> {
  const response = await fetch(`${API}/reviews/${reviewId}/helpful`, { method: on ? "PUT" : "DELETE", headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa ghi được, bạn thử lại nha.");
}

export type ReviewOrder = "helpful" | "newest" | "high" | "low";

/** Máy chủ đã trả bài hữu ích và cụ thể trước; ba cách còn lại xếp lại trên máy. */
export function ordered(reviews: Review[], order: ReviewOrder): Review[] {
  if (order === "helpful") return reviews;
  const newest = (a: Review, b: Review) => b.created_at.localeCompare(a.created_at);
  const sorted = [...reviews].sort(newest);
  if (order === "newest") return sorted;
  return sorted.sort((a, b) => (order === "high" ? b.rating - a.rating : a.rating - b.rating));
}

export async function getCriteria(category: string): Promise<CriteriaSet> {
  const response = await fetch(`${API}/review-criteria?category=${category}`);
  if (!response.ok) throw await failure(response, "Chưa tải được bộ tiêu chí.");
  return response.json();
}

export async function getProfile(placeId: string): Promise<PlaceProfile> {
  const response = await fetch(`${API}/places/${encodeURIComponent(placeId)}/profile`);
  if (!response.ok) throw await failure(response, "Chưa tải được điểm theo tiêu chí.");
  return response.json();
}

export async function getMyReview(placeId: string): Promise<MyReview | null> {
  const response = await fetch(`${API}/places/${encodeURIComponent(placeId)}/reviews/mine`, { headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa tải được đánh giá của bạn.");
  return response.json();
}

export const photoUrl = (name: string) => `${API}/photos/${name}`;

export async function failure(response: Response, fallback: string): Promise<Error> {
  const detail = (await response.json().catch(() => null))?.detail;
  return new Error(typeof detail === "string" ? detail : fallback);
}

export async function getReviews(placeId: string): Promise<Review[]> {
  // Gửi kèm đăng nhập: máy chủ bỏ đánh giá bạn đã báo cáo và của người bạn đã chặn.
  const response = await fetch(`${API}/places/${encodeURIComponent(placeId)}/reviews`, { headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa tải được đánh giá.");
  return response.json();
}

/** Thu nhỏ ảnh ngay trên máy: gửi nhanh hơn và toạ độ chụp trong ảnh không rời điện thoại. */
export async function shrink(file: File): Promise<Blob> {
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file; // máy chủ vẫn kiểm tra và xoá thông tin ẩn
  }
}

export async function sendReview(placeId: string, input: ReviewInput): Promise<{ verified: boolean; updated: boolean }> {
  const form = new FormData();
  form.set("rating", String(input.rating));
  form.set("text", input.text);
  form.set("author_name", input.author);
  input.tags.forEach((tag) => form.append("tags", tag));
  ticksToForm(input.criteria ?? {}).forEach((item) => form.append("criteria", item));
  input.drop?.forEach((name) => form.append("drop", name));
  input.photos.forEach((photo, i) => form.append("photos", photo, `anh-${i + 1}.jpg`));
  if (input.at) {
    form.set("lat", String(input.at.lat));
    form.set("lng", String(input.at.lng));
  }
  const response = await fetch(`${API}/places/${encodeURIComponent(placeId)}/reviews`, { method: "POST", body: form, headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa gửi được đánh giá, bạn thử lại nhé.");
  return response.json();
}
