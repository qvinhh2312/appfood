import { useCallback, useEffect, useRef, useState } from "react";
import { distanceBetween, type LatLng } from "@/lib/distance";

/** Đứng yên thì GPS vẫn nhảy vài mét; nhỏ hơn mức này không vẽ lại. */
const MOVED_M = 12;

const problem = (code: number) =>
  code === 1
    ? "Bạn chưa cho phép định vị. Mở quyền vị trí cho trang này trong trình duyệt rồi thử lại."
    : "Chưa lấy được vị trí. Kiểm tra GPS rồi thử lại.";

/**
 * Vị trí thật của người dùng. Chỉ hỏi quyền khi họ bấm một nút cần vị trí; nếu đã cho phép từ
 * trước thì tự theo dõi. Vị trí nằm trong trình duyệt, chỉ gửi đi khi chỉ đường hoặc tìm quanh đó.
 */
export function useLocation() {
  const [me, setMe] = useState<LatLng | null>(null);
  const latest = useRef<LatLng | null>(null);
  const watch = useRef<number | null>(null);

  const update = useCallback((coords: GeolocationCoordinates) => {
    const at = { lat: coords.latitude, lng: coords.longitude };
    if (latest.current && distanceBetween(latest.current, at) < MOVED_M) return latest.current;
    latest.current = at;
    setMe(at);
    return at;
  }, []);

  const follow = useCallback(() => {
    if (watch.current !== null || !navigator.geolocation) return;
    watch.current = navigator.geolocation.watchPosition(({ coords }) => update(coords), () => {}, {
      enableHighAccuracy: true,
      maximumAge: 5_000,
    });
  }, [update]);

  useEffect(() => {
    let alive = true;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => {
        if (alive && status.state === "granted") follow();
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    };
  }, [follow]);

  const request = useCallback(
    () =>
      new Promise<LatLng>((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error("Trình duyệt này không hỗ trợ định vị."));
        // Đang theo dõi thì vị trí đã mới, khỏi chờ GPS lần nữa.
        if (watch.current !== null && latest.current) return resolve(latest.current);
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            resolve(update(coords));
            follow();
          },
          (error) => reject(new Error(problem(error.code))),
          { enableHighAccuracy: true, timeout: 10_000, maximumAge: 5_000 },
        );
      }),
    [follow, update],
  );

  return { me, request };
}
