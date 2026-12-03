"use client";

import type { Place } from "@/lib/api";
import { useTags } from "@/lib/useTags";
import { Mentions } from "./Mentions";

/** Những gì app thật sự biết về một quán. Thiếu gì thì nói là chưa có. */
export function PlaceFacts({ place }: { place: Place }) {
  const catalog = useTags();
  const labels = (catalog.data?.[place.category] ?? [])
    .flatMap((g) => g.tags)
    .filter((t) => place.tags.includes(t.key))
    .map((t) => t.label);

  return (
    <div className="space-y-1.5 text-sm">
      <p>{place.address ?? "Chưa có địa chỉ"}</p>
      <p>Giờ mở cửa: {place.opening_hours ?? "chưa rõ"}</p>
      <p>Tiêu chí: {labels.length ? labels.join(", ") : "chưa được gắn"}</p>
      <Mentions place={place} />
      <p className="text-xs text-neutral-500">Chưa có điểm đánh giá, review và ảnh.</p>
    </div>
  );
}
