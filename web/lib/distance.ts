export type LatLng = { lat: number; lng: number };

/** Khoảng cách đường chim bay (mét), đủ chính xác ở cỡ một thành phố. */
export function distanceBetween(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.round(Math.hypot(x, y) * 6_371_000);
}
