"use client";

import type { Place } from "@/lib/api";
import type { RankedResult } from "@/lib/chatApi";
import { formatDistance } from "@/lib/geo";

function openText(place: Place, arriveAt?: string | null) {
  if (place.is_open === null) return "Chưa rõ giờ mở cửa";
  if (arriveAt) return `${place.is_open ? "Mở" : "Đóng"} cửa lúc ${arriveAt}`;
  return place.is_open ? "Đang mở" : "Đã đóng cửa";
}

type Props = { result: RankedResult; onPick: (place: Place) => void };

export function ResultCards({ result, onPick }: Props) {
  return (
    <div className="space-y-2">
      {result.matches.length === 0 && (
        <p className="text-sm text-neutral-600">Không có quán nào khớp trong vùng này.</p>
      )}
      {result.matches.map(({ place, matched, missing, guessed }) => {
        const wanted = matched.length + missing.length;
        return (
          <button
            key={place.id}
            type="button"
            onClick={() => onPick(place)}
            className="block w-full rounded-xl border border-neutral-200 p-3 text-left hover:border-orange-400"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{place.name}</span>
              <span className="shrink-0 text-sm text-neutral-500">
                {formatDistance(place.distance_m ?? 0)}
              </span>
            </span>
            <span className="block text-xs text-neutral-500">
              {openText(place, result.criteria.arrive_at)}
              {place.address && ` · ${place.address}`}
            </span>
            {wanted > 0 && (
              <span className="mt-1 block text-xs">
                <span
                  className={matched.length ? "font-medium text-green-700" : "text-neutral-500"}
                >
                  Khớp {matched.length}/{wanted}
                </span>
                {matched.length > 0 && `: ${matched.join(", ")}`}
                {missing.length > 0 && (
                  <span className="text-neutral-500"> · chưa thấy: {missing.join(", ")}</span>
                )}
              </span>
            )}
            {guessed.length > 0 && (
              <span className="block text-xs text-amber-700">
                Đoán từ tên hoặc dữ liệu OSM: {guessed.join(", ")}
              </span>
            )}
          </button>
        );
      })}
      {result.notes.map((note) => (
        <p key={note} className="text-xs text-neutral-500">
          {note}
        </p>
      ))}
    </div>
  );
}
