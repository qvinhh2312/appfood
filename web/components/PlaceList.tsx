"use client";

import { useEffect, useRef } from "react";
import { CATEGORIES, type Place } from "@/lib/api";
import { formatDistance } from "@/lib/geo";
import { useTags } from "@/lib/useTags";
import { Mentions } from "./Mentions";

function status(place: Place) {
  if (place.is_open === null)
    return { text: "Chưa rõ giờ mở cửa", style: "text-neutral-500" };
  return place.is_open
    ? { text: "Đang mở", style: "font-medium text-green-700" }
    : { text: "Đã đóng cửa", style: "font-medium text-red-700" };
}

function updatedAgo(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days < 1 ? "cập nhật hôm nay" : `cập nhật ${days} ngày trước`;
}

type Props = {
  places: Place[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function PlaceList({ places, selectedId, onSelect }: Props) {
  const selected = useRef<HTMLLIElement>(null);
  const catalog = useTags();
  const tagLabels = (p: Place) =>
    (catalog.data?.[p.category] ?? [])
      .flatMap((group) => group.tags)
      .filter((tag) => p.tags.includes(tag.key))
      .map((tag) => tag.label);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  return (
    <ul className="divide-y divide-neutral-100">
      {places.map((p) => {
        const open = status(p);
        const active = p.id === selectedId;
        return (
          <li key={p.id} ref={active ? selected : undefined}>
            <button
              onClick={() => onSelect(p.id)}
              aria-current={active}
              className={`block w-full px-4 py-3 text-left ${active ? "bg-orange-50" : "hover:bg-neutral-50"}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{p.name}</span>
                <span className="shrink-0 text-sm text-neutral-500">
                  {p.distance_m !== null && formatDistance(p.distance_m)}
                </span>
              </span>
              <span className="mt-0.5 block text-xs">
                <span style={{ color: CATEGORIES[p.category].color }}>
                  {CATEGORIES[p.category].label}
                </span>
                {" · "}
                <span className={open.style}>{open.text}</span>
              </span>
              {p.address && (
                <span className="block text-xs text-neutral-500">
                  {p.address}
                </span>
              )}
              {active && (
                <span className="mt-1 block text-xs text-neutral-500">
                  {p.tags.length > 0 && (
                    <span className="block text-neutral-700">
                      {tagLabels(p).join(" · ")}
                    </span>
                  )}
                  {p.opening_hours && (
                    <span className="block">Giờ mở cửa: {p.opening_hours}</span>
                  )}
                  Nguồn: {p.source === "osm" ? "OpenStreetMap" : p.source} ·{" "}
                  {updatedAgo(p.data_updated_at)}
                </span>
              )}
            </button>
            {p.mentions.length > 0 && (
              <div className={`px-4 pb-2 ${active ? "bg-orange-50" : ""}`}>
                <Mentions place={p} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
