import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LatLng } from "@/lib/distance";
import type { Row } from "@/lib/explore";
import { ARRIVED_M, OFF_ROUTE_M, progress, type Mode, type Route } from "@/lib/route";
import { getRoute } from "@/lib/routeApi";
import { distanceBetween } from "@/lib/distance";

const REROUTE_MS = 20_000;

export type Start = { label: string; at: LatLng; live: boolean };

export type Trip = {
  row: Row;
  mode: Mode;
  /** null khi còn đang hỏi vị trí hoặc đã bị từ chối. */
  start: Start | null;
  route: Route | null;
  loading: boolean;
  error: string | null;
  /** Đổi mỗi khi có tuyến mới cần đưa vào khung nhìn (tính lại giữa đường thì giữ nguyên). */
  fit: number;
};

type Options = { me: LatLng | null; request: () => Promise<LatLng> };

export function useDirections({ me, request }: Options) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const abort = useRef<AbortController | null>(null);
  const asked = useRef(0);
  const round = useRef(0);

  const load = useCallback(async (row: Row, mode: Mode, start: Start, quiet = false) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    asked.current = Date.now();
    const id = round.current;
    setTrip((t) => ({
      row, mode, start, error: null, loading: true,
      route: quiet ? (t?.route ?? null) : null,
      fit: t?.fit ?? 0,
    }));
    try {
      const route = await getRoute(start.at, row, mode, controller.signal);
      if (id !== round.current || controller.signal.aborted) return;
      setTrip((t) => t && { ...t, route, loading: false, fit: quiet ? t.fit : t.fit + 1 });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error && error.message !== "Failed to fetch" ? error.message : "Không kết nối được máy chủ.";
      // Tính lại giữa đường mà lỗi thì giữ tuyến cũ.
      setTrip((t) => t && { ...t, loading: false, error: quiet ? t.error : message });
    }
  }, []);

  const go = useCallback(
    async (row: Row, mode: Mode = "motorbike") => {
      const id = ++round.current;
      setTrip({ row, mode, start: null, route: null, loading: true, error: null, fit: 0 });
      try {
        const at = await request();
        if (id === round.current) await load(row, mode, { label: "Vị trí của bạn", at, live: true });
      } catch (error) {
        if (id === round.current) setTrip((t) => t && { ...t, loading: false, error: (error as Error).message });
      }
    },
    [request, load],
  );

  const stop = useCallback(() => {
    round.current++;
    abort.current?.abort();
    setTrip(null);
  }, []);

  const live = trip?.start?.live && me ? me : null;
  const state = useMemo(() => (live && trip?.route ? progress(trip.route, live) : null), [live, trip?.route]);
  const arrived = !!(live && trip && distanceBetween(live, trip.row) <= ARRIVED_M);

  // Đang đi theo tuyến từ vị trí thật thì giữ màn hình sáng; máy không hỗ trợ thì thôi.
  const riding = !!live && !!trip?.route && !arrived;
  useEffect(() => {
    if (!riding || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const hold = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await navigator.wakeLock.request("screen").catch(() => null);
      if (over) void next?.release();
      else lock = next;
    };
    void hold();
    // Chuyển sang app khác là khoá bị thả, quay lại thì xin lại.
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, [riding]);

  // Đi lệch tuyến thì tính lại, nhưng không dồn dập.
  useEffect(() => {
    if (!trip?.route || trip.loading || !live || !state || arrived) return;
    if (state.off <= OFF_ROUTE_M || Date.now() - asked.current < REROUTE_MS) return;
    load(trip.row, trip.mode, { label: "Vị trí của bạn", at: live, live: true }, true);
  }, [trip, live, state, arrived, load]);

  return {
    trip,
    state,
    arrived,
    go,
    stop,
    setMode: (mode: Mode) => {
      if (!trip) return;
      if (!trip.start) return setTrip({ ...trip, mode });
      load(trip.row, mode, trip.start.live && me ? { ...trip.start, at: me } : trip.start);
    },
    startFrom: (start: Start) => trip && load(trip.row, trip.mode, start),
    retry: () => {
      if (!trip) return;
      if (trip.start) load(trip.row, trip.mode, trip.start);
      else go(trip.row, trip.mode);
    },
  };
}

export type Directions = ReturnType<typeof useDirections>;
