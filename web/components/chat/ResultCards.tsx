"use client";

import type { Place } from "@/lib/api";
import type { RankedResult } from "@/lib/chatApi";
import { formatDistance } from "@/lib/geo";
import { arrivalText } from "@/lib/suggestions";
import { Mentions } from "../Mentions";
import { PlaceFacts } from "../PlaceFacts";

function openText(place: Place, arrival: string) {
  if (place.is_open === null) return "Chưa rõ giờ mở cửa";
  if (arrival) return `${place.is_open ? "Mở" : "Đóng"} cửa ${arrival}`;
  return place.is_open ? "Đang mở" : "Đã đóng cửa";
}

type Props = {
  result: RankedResult;
  selectedId: string | null;
  onPick: (place: Place) => void;
};

/** Thẻ quán trong khung chat (điện thoại). Màn hình rộng dùng danh sách bên phải. */
export function ResultCards({ result, selectedId, onPick }: Props) {
  const arrival = arrivalText(result.criteria.arrive_at, result.criteria.arrive_date);
  return (
    <div className="space-y-2 min-[1100px]:hidden">
      {result.matches.length === 0 && (
        <p className="text-sm text-neutral-600">
          Không có quán nào khớp trong vùng này.
        </p>
      )}
      {result.matches.map(({ place, matched, missing, guessed }) => {
        const wanted = matched.length + missing.length;
        return (
          <div
            key={place.id}
            className="rounded-xl border border-neutral-200 p-3 hover:border-orange-400"
          >
            <button
              type="button"
              onClick={() => onPick(place)}
              className="block w-full text-left"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{place.name}</span>
                <span className="shrink-0 text-sm text-neutral-500">
                  {formatDistance(place.distance_m ?? 0)}
                </span>
              </span>
              <span className="block text-xs text-neutral-500">
                {openText(place, arrival)}
                {place.address && ` · ${place.address}`}
              </span>
              {wanted > 0 && (
                <span className="mt-1 block text-xs">
                  <span
                    className={
                      matched.length
                        ? "font-medium text-green-700"
                        : "text-neutral-500"
                    }
                  >
                    Khớp {matched.length}/{wanted}
                  </span>
                  {matched.length > 0 && `: ${matched.join(", ")}`}
                  {missing.length > 0 && (
                    <span className="text-neutral-500">
                      {" "}
                      · chưa thấy: {missing.join(", ")}
                    </span>
                  )}
                </span>
              )}
              {guessed.length > 0 && (
                <span className="block text-xs text-amber-700">
                  Đoán từ tên hoặc dữ liệu OSM: {guessed.join(", ")}
                </span>
              )}
            </button>
            {place.id === selectedId ? (
              <div className="mt-2 border-t border-neutral-100 pt-2">
                <PlaceFacts place={place} />
                <a href={`/places/${place.id}`} target="_blank" className="text-sm underline">
                  Xem chi tiết
                </a>
              </div>
            ) : (
              <Mentions place={place} />
            )}
          </div>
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
