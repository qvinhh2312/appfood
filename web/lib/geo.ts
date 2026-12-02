export type LatLng = { lat: number; lng: number };
export type Area = LatLng & { radius: number };

export const MIN_RADIUS = 200;
export const MAX_RADIUS = 10_000;
export const DEFAULT_RADIUS = 2_000;
export const QUICK_RADII = [500, 1_000, 2_000, 3_000, 5_000, 10_000];

const EARTH_RADIUS = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

export function distanceM(a: LatLng, b: LatLng): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(h));
}

/** Đường tròn khép kín dạng [lng, lat][]. Xấp xỉ phẳng, đủ chính xác với bán kính tối đa 10 km. */
export function circleRing(center: LatLng, radius: number, points = 96): [number, number][] {
  const dLat = (radius / EARTH_RADIUS) * (180 / Math.PI);
  const dLng = dLat / Math.cos(rad(center.lat));
  const ring: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * 2 * Math.PI;
    ring.push([center.lng + dLng * Math.cos(angle), center.lat + dLat * Math.sin(angle)]);
  }
  ring.push(ring[0]);
  return ring;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} km`;
}

/** Đọc chuỗi "vĩ độ, kinh độ" (dạng sao chép được từ các trang bản đồ). */
export function parseLatLng(text: string): LatLng | null {
  const match = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
