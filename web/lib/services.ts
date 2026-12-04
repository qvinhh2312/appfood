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

export function splitByOpening<T extends { is_open: boolean | null }>(places: T[]) {
  return {
    open: places.filter((p) => p.is_open === true),
    unknown: places.filter((p) => p.is_open === null),
    closed: places.filter((p) => p.is_open === false).length,
  };
}

// Dựa trên tên, nên vẫn phải nhắc người dùng gọi 115.
const SPECIALTY =
  /mắt|da liễu|phụ sản|sản nhi|tâm thần|răng|thẩm mỹ|châm cứu|y học cổ truyền|nam học|vô sinh|hiếm muộn|phổi|lão khoa|bỏng|thể thao|dinh dưỡng|ung bướu|nội tiết|tai mũi họng|phục hồi|điều dưỡng|bệnh viện k(?!\p{L})|\beye\b/iu;

export const takesEmergencies = (name: string) => !SPECIALTY.test(name.normalize("NFC"));
