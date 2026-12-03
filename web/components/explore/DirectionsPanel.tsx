"use client";

import { Bike, Car, Flag, Footprints, LocateFixed, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LatLng } from "@/lib/distance";
import { formatDistance } from "@/lib/geo";
import { formatDuration, MODES, type Mode } from "@/lib/route";
import { KINDS } from "./kinds";
import type { Directions, Start } from "./useDirections";

const ICONS: Record<Mode, LucideIcon> = { motorbike: Bike, walk: Footprints, car: Car };

type Props = {
  directions: Directions;
  /** Điểm đi thay thế khi không dùng vị trí thật (điểm ghim hoặc giữa khu đang xem). */
  fallback: Start;
  onStep: (at: LatLng) => void;
  onClose: () => void;
};

export function DirectionsPanel({ directions, fallback, onStep, onClose }: Props) {
  const { trip, state, arrived } = directions;
  if (!trip) return null;
  const { row, route, loading, error, mode, start } = trip;
  const kind = KINDS[row.kind];
  const meters = state ? state.remaining_m : (route?.distance_m ?? 0);
  const seconds = route ? (state ? (route.duration_s * meters) / Math.max(1, route.distance_m) : route.duration_s) : 0;

  return (
    <section aria-label={`Chỉ đường tới ${row.name}`} className="space-y-3 px-4 pb-6">
      <div className="flex items-start gap-2">
        <div className={`enamel min-w-0 flex-1 px-3 py-2 ${kind.plate}`}>
          <p className="text-sm font-medium">Đường tới</p>
          <h2 className="font-heading text-2xl leading-tight font-bold">{row.name}</h2>
        </div>
        <Button variant="outline" className="size-11 shrink-0" onClick={onClose} aria-label="Dừng chỉ đường">
          <X className="size-5" />
        </Button>
      </div>

      <div role="group" aria-label="Đi bằng gì" className="grid grid-cols-3 gap-2">
        {(Object.keys(MODES) as Mode[]).map((m) => {
          const Icon = ICONS[m];
          return (
            <Button key={m} variant={m === mode ? "default" : "outline"} aria-pressed={m === mode} className="h-11 gap-1.5 px-1 text-sm" onClick={() => directions.setMode(m)}>
              <Icon aria-hidden className="size-4" /> {MODES[m]}
            </Button>
          );
        })}
      </div>

      <div aria-live="polite" className="space-y-2">
        {loading && !route && <p className="text-sm text-muted-foreground">{start ? "Đang tìm đường…" : "Đang lấy vị trí của bạn…"}</p>}
        {error && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button className="h-11 px-4" onClick={directions.retry}>
                Thử lại
              </Button>
              {!start && (
                <Button variant="outline" className="h-11 px-4" onClick={() => directions.startFrom(fallback)}>
                  Đi từ {fallback.label}
                </Button>
              )}
            </div>
          </div>
        )}
        {route && (
          <>
            {arrived ? (
              <p className="font-heading text-2xl font-bold text-open">Tới nơi rồi, ăn ngon nhé!</p>
            ) : (
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-heading text-4xl leading-tight font-bold">{formatDuration(seconds)}</span>
                <span className="font-heading text-2xl leading-tight font-semibold text-muted-foreground">{formatDistance(Math.round(meters))}</span>
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              Đi từ {start?.live ? "vị trí của bạn, tự cập nhật khi bạn di chuyển" : start?.label}. Thời gian chưa tính tắc đường.
            </p>
            {state && !arrived && (
              <p className="flex items-start gap-2 rounded-lg bg-sign px-3 py-2 font-medium text-sign-foreground">
                <LocateFixed aria-hidden className="mt-0.5 size-5 shrink-0" />
                {route.steps[state.next].text}
              </p>
            )}
          </>
        )}
      </div>

      {route && (
        <ol aria-label="Các chặng" className="border-t border-border">
          {route.steps.map((step, i) => (
            <li key={i} className="border-b border-border">
              <button
                type="button"
                aria-current={state?.next === i || undefined}
                onClick={() => onStep({ lng: step.at[0], lat: step.at[1] })}
                className="flex min-h-12 w-full items-center gap-3 py-2 text-left hover:bg-muted aria-current:bg-muted"
              >
                <span className="font-heading flex size-7 shrink-0 items-center justify-center rounded-[4px] bg-primary text-base font-bold text-primary-foreground">
                  {i === route.steps.length - 1 ? <Flag aria-hidden className="size-4" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1 text-sm">{step.text}</span>
                {step.distance_m > 0 && <span className="shrink-0 text-sm text-muted-foreground">{formatDistance(step.distance_m)}</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="text-sm text-pretty text-muted-foreground">
        Điểm đi và điểm đến được gửi tới máy chủ chỉ đường của OpenStreetMap (FOSSGIS) để tính tuyến.
      </p>
    </section>
  );
}
