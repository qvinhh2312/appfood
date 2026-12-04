/** Luật của trang nhập tại chỗ: dựng chuỗi giờ mở cửa và cách gọi nguồn kiểm. */

export type VerifySource = "seen" | "asked" | "sign" | "remote";

/** Người nhập chọn cách mình biết. */
export const SOURCE_CHOICES: Record<VerifySource, string> = {
  seen: "Mình xem tại quán",
  asked: "Hỏi nhân viên",
  sign: "Biển hiệu, menu",
  remote: "Gọi điện, trang của quán",
};

/** Người đọc thấy ở trang quán. */
export const SOURCE_SHOWN: Record<VerifySource, string> = {
  seen: "xem tại quán",
  asked: "hỏi nhân viên",
  sign: "theo biển hiệu, menu",
  remote: "gọi điện hoặc xem trang của quán",
};

export const WEEKDAYS: [string, string][] = [
  ["Mo", "Thứ hai"],
  ["Tu", "Thứ ba"],
  ["We", "Thứ tư"],
  ["Th", "Thứ năm"],
  ["Fr", "Thứ sáu"],
  ["Sa", "Thứ bảy"],
  ["Su", "Chủ nhật"],
];

export type HoursDraft =
  | { mode: "keep" }
  | { mode: "always" }
  | { mode: "daily"; open: string; close: string; off: string }
  | { mode: "text"; raw: string }
  | { mode: "unknown" };

/**
 * Chuỗi gửi lên máy chủ: undefined là giữ nguyên, "" là chưa rõ, null là nhập chưa xong.
 * Đóng sau nửa đêm (18:00-02:00) máy chủ tự hiểu.
 */
export function hoursValue(draft: HoursDraft): string | null | undefined {
  if (draft.mode === "keep") return undefined;
  if (draft.mode === "always") return "24/7";
  if (draft.mode === "unknown") return "";
  if (draft.mode === "text") return draft.raw.trim() || null;
  if (!draft.open || !draft.close || draft.open === draft.close) return null;
  const days = `${draft.open}-${draft.close}`;
  return draft.off ? `${days}; ${draft.off} off` : days;
}
