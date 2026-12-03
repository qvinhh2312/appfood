"use client";

import type { Place } from "@/lib/api";
import { countSources, PLATFORM, purposeCounts } from "@/lib/mentions";
import { useTags } from "@/lib/useTags";

const MAX_LINKS = 3;

/** Lượt gợi ý kèm nguồn: app chỉ nói ai gợi ý, người dùng tự xem và đánh giá. */
export function Mentions({ place }: { place: Place }) {
  const catalog = useTags();
  const mentions = place.mentions;
  if (!mentions.length) return null;
  const labels = new Map(
    (catalog.data?.[place.category] ?? [])
      .flatMap((g) => g.tags)
      .map((t) => [t.key, t.label]),
  );
  const purposes = purposeCounts(mentions).filter((p) => labels.has(p.key));

  return (
    <div className="text-xs">
      <p className="text-violet-800">
        {purposes.length
          ? `Được gợi ý: ${purposes.map((p) => `${labels.get(p.key)} (${p.sources} nguồn)`).join(", ")}`
          : `${countSources(mentions)} nguồn nhắc tới`}
      </p>
      <p className="flex flex-wrap gap-x-3">
        {mentions.slice(0, MAX_LINKS).map((m) => (
          <a
            key={m.url}
            href={m.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline"
          >
            Xem {PLATFORM[m.platform]} {m.author}
          </a>
        ))}
      </p>
    </div>
  );
}
