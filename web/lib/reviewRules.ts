/** Quy tắc nhỏ của đánh giá, không phụ thuộc gì để kiểm được bằng node. */

/** Chỉ quán ăn và cafe có bộ tiêu chí. */
export const rated = (category: string) => category === "restaurant" || category === "cafe";

/** Nhóm đặc điểm là khoảng giá đã trả (api/app/tags.py BUDGET_GROUPS). */
export const isPriceGroup = (label: string) => label.startsWith("Ngân sách");

/** Quán được mở từ link nhờ đánh giá: nhớ tới khi người được nhờ mở form. */
export const INVITE_KEY = "appfood.viet";
export const inviteUrl = (origin: string, placeId: string) => `${origin}/?quan=${encodeURIComponent(placeId)}&viet=1`;

/** Dạng máy chủ nhận: "mã:good" hoặc "mã:bad". */
export const ticksToForm = (ticks: Record<string, boolean>) => Object.entries(ticks).map(([code, good]) => `${code}:${good ? "good" : "bad"}`);
