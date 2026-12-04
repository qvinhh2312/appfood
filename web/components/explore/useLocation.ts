import { useCallback, useEffect, useRef, useState } from "react";
import { distanceBetween, type LatLng } from "@/lib/distance";

/** Đứng yên thì GPS vẫn nhảy vài mét; nhỏ hơn mức này không vẽ lại. */
const MOVED_M = 12;

const problem = (code: number) =>
  code === 1
    ? "Bạn chưa cho phép định vị. Mở quyền vị trí cho trang này trong trình duyệt rồi thử lại."
    : "Chưa lấy được vị trí. Kiểm tra GPS rồi thử lại.";

/** Đã hỏi quyền vị trí lúc mở app một lần rồi; sau đó chỉ hỏi khi người dùng bấm. */
const ASKED = "appfood.hoi-vi-tri";

function firstVisit() {
  try {
    if (localStorage.getItem(ASKED)) return false;
    localStorage.setItem(ASKED, "1");
    return true;
  } catch {
    return false;
  }
}

/**
 * Vị trí thật của người dùng. Lần mở đầu hỏi quyền một lần để màn đầu bày quán quanh bạn; từ đó
 * chỉ hỏi khi họ bấm một nút cần vị trí. Đã cho phép thì tự theo dõi. Vị trí nằm trong trình
 * duyệt, gửi tới máy chủ của app khi tìm quanh đó hoặc chỉ đường.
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
        if (!alive) return;
        if (status.state === "granted") follow();
        else if (status.state === "prompt" && firstVisit())
          navigator.geolocation?.getCurrentPosition(
            ({ coords }) => {
              if (!alive) return;
              update(coords);
              follow();
            },
            () => {},
            { timeout: 20_000, maximumAge: 60_000 },
          );
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    };
  }, [follow, update]);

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
