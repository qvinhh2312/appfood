import type { LatLng } from "./distance.ts";

/** Đọc toạ độ người dùng gõ hoặc dán: "21.0367, 105.7826", "21.0367 105.7826", hoặc dạng Google Maps. */
export function parseCoords(input: string): LatLng | null {
  const numbers = input.match(/-?\d+(?:[.,]\d+)?/g)?.map((n) => Number(n.replace(",", "."))) ?? [];
  if (numbers.length !== 2) return null;
  let [lat, lng] = numbers;
  // Dán ngược (kinh độ trước): Hà Nội có kinh độ lớn hơn nhiều so với vĩ độ.
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) [lat, lng] = [lng, lat];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** Giờ đã lưu ("07:00-22:00" hoặc "24/7") về dạng form. */
export function hoursFrom(raw: string | null): { hours: "unknown" | "range" | "all"; open: string; close: string } {
  if (raw === "24/7") return { hours: "all", open: "07:00", close: "22:00" };
  const range = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(raw ?? "");
  return range ? { hours: "range", open: range[1], close: range[2] } : { hours: "unknown", open: "07:00", close: "22:00" };
}
