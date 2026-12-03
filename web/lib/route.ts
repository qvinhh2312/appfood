/** Chỉ đường trong app: gọi API và theo dõi người dùng đang ở đâu trên tuyến. */
import { distanceBetween, type LatLng } from "./distance.ts";

export type Mode = "motorbike" | "walk" | "car";
export const MODES: Record<Mode, string> = { motorbike: "Xe máy", walk: "Đi bộ", car: "Ô tô" };

export type Step = { text: string; distance_m: number; at: [number, number] };
export type Route = { distance_m: number; duration_s: number; points: [number, number][]; steps: Step[] };

/** Lệch khỏi tuyến quá mức này thì tính lại đường. */
export const OFF_ROUTE_M = 70;
export const ARRIVED_M = 35;

const at = ([lng, lat]: [number, number]) => ({ lat, lng });

function nearest(points: [number, number][], where: LatLng): { index: number; off: number } {
  let index = 0;
  let off = Infinity;
  points.forEach((p, i) => {
    const d = distanceBetween(where, at(p));
    if (d < off) [index, off] = [i, d];
  });
  return { index, off };
}

export type Progress = { off: number; remaining_m: number; /** Chỉ dẫn sắp tới. */ next: number };

export function progress(route: Route, me: LatLng): Progress {
  const here = nearest(route.points, me);
  let remaining = 0;
  for (let i = here.index; i + 1 < route.points.length; i++) {
    remaining += distanceBetween(at(route.points[i]), at(route.points[i + 1]));
  }
  const next = route.steps.findIndex((s) => nearest(route.points, at(s.at)).index > here.index);
  return { off: here.off, remaining_m: remaining, next: next < 0 ? route.steps.length - 1 : next };
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} phút`;
  return `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
}
