"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CATEGORIES, getPlace } from "@/lib/api";
import { PlaceFacts } from "./PlaceFacts";

export function PlaceDetail() {
  const { id } = useParams<{ id: string }>();
  const place = useQuery({ queryKey: ["place", id], queryFn: () => getPlace(id) });

  return (
    <main className="mx-auto max-w-xl space-y-3 p-4">
      <Link href="/" className="text-sm underline">
        Về bản đồ
      </Link>
      {place.isPending && <p className="text-sm text-neutral-500">Đang tải…</p>}
      {place.isError && <p className="text-sm text-red-700">Không tải được địa điểm này.</p>}
      {place.data && (
        <>
          <h1 className="text-2xl font-semibold">{place.data.name}</h1>
          <p className="text-sm text-neutral-500">
            {CATEGORIES[place.data.category].label}
            {place.data.is_open !== null && (place.data.is_open ? " · Đang mở" : " · Đã đóng cửa")}
          </p>
          <PlaceFacts place={place.data} />
          <p className="text-xs text-neutral-400">
            Dữ liệu cập nhật {new Date(place.data.data_updated_at).toLocaleDateString("vi-VN")}.
            {place.data.source === "osm" && " © những người đóng góp OpenStreetMap (ODbL)."}
          </p>
        </>
      )}
    </main>
  );
}
