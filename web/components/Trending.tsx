"use client";

import { useQuery } from "@tanstack/react-query";
import { getTrending, type Place } from "@/lib/api";
import { formatDistance, type Area } from "@/lib/geo";
import { Mentions } from "./Mentions";

export function Trending({
  area,
  onPick,
}: {
  area: Area;
  onPick: (place: Place) => void;
}) {
  const trending = useQuery({
    queryKey: ["places", "trending", area],
    queryFn: ({ signal }) => getTrending(area, signal),
  });
  if (!trending.data?.length) return null;

  return (
    <section className="border-b border-neutral-100 bg-violet-50 px-4 py-2">
      <h2 className="text-sm font-semibold">Đang được nhắc (30 ngày qua)</h2>
      <ul className="divide-y divide-violet-100">
        {trending.data.map((place) => (
          <li key={place.id} className="py-1.5">
            <button
              onClick={() => onPick(place)}
              className="flex w-full items-baseline justify-between gap-3 text-left text-sm"
            >
              <span className="font-medium">{place.name}</span>
              <span className="shrink-0 text-neutral-500">
                {formatDistance(place.distance_m ?? 0)}
              </span>
            </button>
            <Mentions place={place} />
          </li>
        ))}
      </ul>
    </section>
  );
}
