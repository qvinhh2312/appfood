"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getDataCheck } from "@/lib/adminApi";

const AREAS: [string, string][] = [
  ["cau-giay", "Cầu Giấy"],
  ["dong-da", "Đống Đa"],
  ["hoan-kiem", "Hoàn Kiếm"],
  ["ba-dinh", "Ba Đình"],
  ["hai-ba-trung", "Hai Bà Trưng"],
  ["tay-ho", "Tây Hồ"],
  ["thanh-xuan", "Thanh Xuân"],
  ["long-bien", "Long Biên"],
  ["gia-lam", "Gia Lâm"],
  ["", "Mọi khu vực"],
];

const message = (error: unknown) => (error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message);
const number = (value: number) => value.toLocaleString("vi-VN");

/** Chỗ nào trong dữ liệu quán cần mở ra xem lại. Chỉ chạy khi bấm, vì quét cả khu. */
export function DataCheck({ token, onFind }: { token: string; onFind: (name: string) => void }) {
  const [area, setArea] = useState("cau-giay");
  const [asked, setAsked] = useState(false);
  const found = useQuery({ queryKey: ["admin", "data-check", area], queryFn: () => getDataCheck(token, area), enabled: asked, retry: false });
  return (
    <section aria-label="Kiểm dữ liệu quán" className="space-y-3 border-t border-neutral-200 pt-4">
      <h2 className="font-semibold">Kiểm dữ liệu quán</h2>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Khu vực cần kiểm" value={area} onChange={(e) => setArea(e.target.value)} className="h-11 rounded-lg border border-neutral-300 px-3 text-sm">
          {AREAS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button className="h-11 rounded-lg border border-neutral-300 px-4 text-sm" disabled={found.isFetching} onClick={() => (asked ? void found.refetch() : setAsked(true))}>
          {found.isFetching ? "Đang kiểm…" : "Kiểm dữ liệu"}
        </button>
      </div>
      {found.isError && (
        <p role="alert" className="text-sm text-red-700">
          {message(found.error)}
        </p>
      )}
      {found.data && (
        <>
          <p className="text-sm text-neutral-600">
            {number(found.data.total)} quán ăn, cafe, photobooth đang mở.{" "}
            {Object.entries(found.data.missing)
              .map(([label, count]) => `${label}: ${number(count)}`)
              .join(" · ")}
          </p>
          {found.data.checks.map((check) =>
            check.count === 0 ? (
              <p key={check.key} className="px-3 text-sm text-neutral-500">
                {check.label}: không thấy
              </p>
            ) : (
              <details key={check.key} className="rounded-lg border border-neutral-200">
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm font-semibold">
                  {check.label}
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900">{number(check.count)}</span>
                </summary>
                <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
                  {check.places.map((place) => (
                    <li key={place.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block font-medium break-words">{place.name}</span>
                        {place.detail && <span className="block break-words text-neutral-700">{place.detail}</span>}
                        {place.address && <span className="block break-words text-neutral-500">{place.address}</span>}
                      </span>
                      <button className="h-11 shrink-0 rounded-lg border border-neutral-300 px-3" aria-label={`Mở ${place.name} ở tab Quán`} onClick={() => onFind(place.name)}>
                        Mở
                      </button>
                    </li>
                  ))}
                </ul>
                {check.count > check.places.length && (
                  <p className="border-t border-neutral-100 px-3 py-2 text-sm text-neutral-500">Đang hiện {check.places.length} quán mới sửa nhất; xử lý xong thì kiểm lại.</p>
                )}
              </details>
            ),
          )}
        </>
      )}
    </section>
  );
}
