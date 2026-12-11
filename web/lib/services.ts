/** Tìm nơi cần gấp: xăng, thuốc, tạp hóa, bệnh viện, photobooth. */
import type { ServiceKind } from "./intent.ts";

export const SERVICE_NAMES: Record<ServiceKind, string> = {
  fuel: "trạm xăng",
  pharmacy: "hiệu thuốc",
  convenience: "cửa hàng tiện lợi, tạp hóa",
  hospital: "bệnh viện",
  photobooth: "photobooth",
};

/** Bán kính tự đặt (mét). Bệnh viện đa khoa và photobooth thưa hơn nên tìm rộng ngay từ đầu. */
export const startRadius = (kind: ServiceKind) => (kind === "hospital" || kind === "photobooth" ? 5000 : 2000);
export const WIDER = [3000, 5000, 10000];

type Backing = { verified_at?: string | null; review_count?: number; source_count?: number | null };

/** Có người đã kiểm, đã đánh giá, hoặc từ hai nguồn cùng ghi: ít rủi ro đi tới nơi rồi không thấy. */
export const backed = (p: Backing) => !!p.verified_at || (p.review_count ?? 0) > 0 || (p.source_count ?? 0) >= 2;

/**
 * Nơi có từ hai nguồn đứng trước, trong mỗi nhóm vẫn theo thứ tự đang có (gần trước). Bệnh viện
 * giữ nguyên theo độ gần: lúc cấp cứu thì nơi gần nhất phải đứng đầu.
 */
export function backedFirst<T extends Backing & { category?: string }>(places: T[]): T[] {
  return [...places].sort((a, b) => (a.category === "hospital" || b.category === "hospital" ? 0 : Number(backed(b)) - Number(backed(a))));
}

export function splitByOpening<T extends Backing & { is_open: boolean | null; category?: string }>(places: T[]) {
  const sorted = backedFirst(places);
  return {
    open: sorted.filter((p) => p.is_open === true),
    unknown: sorted.filter((p) => p.is_open === null),
    closed: places.filter((p) => p.is_open === false).length,
  };
}

// Dựa trên tên, nên vẫn phải nhắc người dùng gọi 115.
const SPECIALTY =
  /mắt|da liễu|phụ sản|sản nhi|tâm thần|răng|thẩm mỹ|châm cứu|y học cổ truyền|nam học|vô sinh|hiếm muộn|phổi|lão khoa|bỏng|thể thao|dinh dưỡng|ung bướu|nội tiết|tai mũi họng|phục hồi|điều dưỡng|bệnh viện k(?!\p{L})|\beye\b/iu;

export const takesEmergencies = (name: string) => !SPECIALTY.test(name.normalize("NFC"));
