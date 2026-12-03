"use client";

import { useEffect, useRef } from "react";
import { CATEGORIES, type Place } from "@/lib/api";
import type { RankedResult } from "@/lib/chatApi";
import { formatDistance } from "@/lib/geo";
import { arrivalText, matchText, type Suggestion } from "@/lib/suggestions";
import { PlaceFacts } from "./PlaceFacts";

type Props = {
  results: RankedResult[];
  suggestions: Suggestion[];
  selectedId: string | null;
  onSelect: (place: Place) => void;
  onClose: () => void;
};

/** Danh sách gợi ý bên phải bản đồ (máy tính). Số thứ tự trùng với ghim trên bản đồ. */
export function SuggestionPanel({ results, suggestions, selectedId, onSelect, onClose }: Props) {
  const current = useRef<HTMLLIElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  return (
    <aside className="flex h-full flex-col rounded-xl bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-2">
        <h2 className="text-sm font-semibold">Gợi ý cho bạn</h2>
        <button onClick={onClose} className="text-xs underline">
          Ẩn
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {results.map((result, stage) => (
          <section key={stage}>
            {results.length > 1 && (
              <h3 className="bg-neutral-50 px-4 py-1.5 text-xs font-medium">
                Chặng {stage + 1}: {CATEGORIES[result.criteria.category].label}{" "}
                {arrivalText(result.criteria.arrive_at, result.criteria.arrive_date)}
              </h3>
            )}
            <ol>
              {suggestions
                .filter((s) => s.stage === stage)
                .map(({ rank, match }) => {
                  const { place } = match;
                  const active = place.id === selectedId;
                  return (
                    <li
                      key={place.id}
                      ref={active ? current : undefined}
                      className={`border-b border-neutral-100 px-4 py-2.5 ${active ? "bg-orange-50" : ""}`}
                    >
                      <button
                        type="button"
                        aria-expanded={active}
                        onClick={() => onSelect(place)}
                        className="flex w-full gap-2 text-left"
                      >
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-orange-600 text-xs font-semibold text-white">
                          {rank}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{place.name}</span>
                          <span className="block text-xs text-neutral-500">
                            {[
                              formatDistance(place.distance_m ?? 0),
                              matchText(match),
                              place.recent_sources
                                ? `${place.recent_sources} nguồn nhắc tới`
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {match.matched.length > 0 && (
                            <span className="block text-xs text-green-700">
                              {match.matched.join(", ")}
                            </span>
                          )}
                          {match.guessed.length > 0 && (
                            <span className="block text-xs text-amber-700">
                              Đoán từ tên hoặc dữ liệu OSM: {match.guessed.join(", ")}
                            </span>
                          )}
                        </span>
                      </button>
                      {active && (
                        <div className="mt-2 pl-8">
                          <PlaceFacts place={place} />
                          <a
                            href={`/places/${place.id}`}
                            target="_blank"
                            className="mt-1 inline-block text-sm font-medium text-orange-700 underline"
                          >
                            Xem chi tiết
                          </a>
                        </div>
                      )}
                    </li>
                  );
                })}
            </ol>
            {result.notes.map((note) => (
              <p key={note} className="px-4 py-1 text-xs text-neutral-500">
                {note}
              </p>
            ))}
          </section>
        ))}
      </div>
      <p className="border-t border-neutral-100 px-4 py-2 text-[11px] text-neutral-500">
        Xếp theo độ khớp tiêu chí, độ tin cậy dữ liệu, lượt được nhắc và khoảng cách. Chưa có điểm
        đánh giá.
      </p>
    </aside>
  );
}
