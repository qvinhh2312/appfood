"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { addressLocation, searchAddress, searchPlaces, type Place } from "@/lib/api";
import { formatDistance, MAX_RADIUS, type Area, type LatLng } from "@/lib/geo";
import type { SavedArea } from "@/lib/history";
import { useDebounced } from "@/lib/useDebounced";
import { AreaHistory } from "./AreaHistory";

type Props = {
  area: Area;
  areaLabel: string;
  history: SavedArea[];
  onHistoryChange: (areas: SavedArea[]) => void;
  onOpenArea: (area: SavedArea) => void;
  onGoTo: (at: LatLng) => void;
  onPickPlace: (place: Place) => void;
};

export function SearchBar(props: Props) {
  const { area, areaLabel } = props;
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const q = useDebounced(text.trim(), 300);
  const searching = q.length >= 2;

  const places = useQuery({
    queryKey: ["by-name", q, area.lat, area.lng],
    queryFn: ({ signal }) =>
      searchPlaces({ ...area, radius: MAX_RADIUS }, { q, limit: 6 }, signal),
    enabled: open && searching,
  });
  const addresses = useQuery({
    queryKey: ["address", q],
    queryFn: ({ signal }) => searchAddress(q, area, signal),
    enabled: open && searching,
  });

  const close = () => {
    setOpen(false);
    setText("");
    input.current?.blur();
  };

  const empty =
    searching &&
    places.isSuccess &&
    !places.data.places.length &&
    !addresses.isFetching &&
    !addresses.data?.length;

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 shadow-md">
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => e.key === "Escape" && close()}
          placeholder="Tìm địa chỉ hoặc tên quán"
          aria-label="Tìm địa chỉ hoặc tên quán"
          className="h-11 min-w-0 flex-1 bg-transparent outline-none"
        />
        {open && (
          <button onClick={close} className="text-sm text-neutral-500">
            Đóng
          </button>
        )}
      </div>
      <p className="mt-1 w-fit max-w-full truncate rounded-full bg-white/90 px-3 py-0.5 text-xs text-neutral-700 shadow-sm">
        Trong {formatDistance(area.radius)} quanh {areaLabel}
      </p>

      {open && (
        <div className="absolute inset-x-0 top-12 z-30 max-h-[55dvh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-xl">
          {!searching ? (
            <AreaHistory
              areas={props.history}
              onChange={props.onHistoryChange}
              onOpen={(a) => {
                props.onOpenArea(a);
                close();
              }}
            />
          ) : (
            <ul className="divide-y divide-neutral-100">
              {places.data?.places.map((p) => (
                <li key={p.id}>
                  <button
                    className="block w-full px-4 py-2.5 text-left hover:bg-neutral-50"
                    onClick={() => {
                      props.onPickPlace(p);
                      close();
                    }}
                  >
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-neutral-500">
                      {formatDistance(p.distance_m ?? 0)}
                      {p.address && ` · ${p.address}`}
                    </span>
                  </button>
                </li>
              ))}
              {addresses.data?.map((s) => (
                <li key={s.ref}>
                  <button
                    className="block w-full px-4 py-2.5 text-left text-sm hover:bg-neutral-50"
                    onClick={async () => {
                      close();
                      props.onGoTo(await addressLocation(s.ref));
                    }}
                  >
                    📍 {s.label}
                  </button>
                </li>
              ))}
              {places.isError && (
                <li className="px-4 py-3 text-sm text-red-700">Không kết nối được máy chủ.</li>
              )}
              {empty && (
                <li className="px-4 py-3 text-sm text-neutral-500">Không tìm thấy “{q}”.</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
