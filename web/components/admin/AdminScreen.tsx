"use client";

import Link from "next/link";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  getProgress,
  listPlaces,
  PAGE_SIZE,
  type AdminPlace,
  type ListFilter,
  type ListState,
} from "@/lib/adminApi";
import { CATEGORIES } from "@/lib/api";
import { useDebounced } from "@/lib/useDebounced";
import { AdminGate } from "./AdminGate";
import { AutoBadge } from "./AutoChecks";
import { LinkQueue } from "./LinkQueue";
import { MetricsPanel } from "./MetricsPanel";
import { PlaceEditor } from "./PlaceEditor";
import { ReportQueue } from "./ReportQueue";
import { ReviewQueue } from "./ReviewQueue";
import { SuggestionQueue } from "./SuggestionQueue";

const AREA_NAMES: Record<string, string> = {
  "cau-giay": "Cầu Giấy",
  "dong-da": "Đống Đa",
  "hoan-kiem": "Hoàn Kiếm",
  "ba-dinh": "Ba Đình",
  "hai-ba-trung": "Hai Bà Trưng",
  "tay-ho": "Tây Hồ",
  "thanh-xuan": "Thanh Xuân",
  "long-bien": "Long Biên",
  "gia-lam": "Gia Lâm",
};
const STATES: Record<ListState, string> = {
  review: "Máy chưa chắc, cần xem",
  auto_ok: "Máy thấy khớp (xem thử)",
  todo: "Chưa kiểm tra",
  no_hours: "Thiếu giờ mở cửa",
  verified: "Đã kiểm tra",
  all: "Tất cả",
};
const TARGET_PER_AREA = 300; // mục 11: 300 đến 500 quán nổi bật mỗi quận
const SELECT = "rounded-lg border border-neutral-300 px-2 py-1.5 text-sm";

type Selection = { place: AdminPlace | null } | null;

export function AdminScreen() {
  return <AdminGate title="Nhập liệu quán">{(token, signOut) => <Workspace key={token} token={token} onSignOut={signOut} />}</AdminGate>;
}

function Workspace({
  token,
  onSignOut,
}: {
  token: string;
  onSignOut: () => void;
}) {
  const client = useQueryClient();
  const [filter, setFilter] = useState<ListFilter>({
    area: "cau-giay",
    category: "",
    state: "review",
    q: "",
    offset: 0,
  });
  const [selection, setSelection] = useState<Selection>(null);
  const [view, setView] = useState<"places" | "links" | "reviews" | "suggestions" | "reports" | "metrics">("places");
  const [version, setVersion] = useState(0);
  const dirty = useRef(false);
  const q = useDebounced(filter.q, 300);
  const query = { ...filter, q: q.trim() };

  const list = useQuery({
    queryKey: ["admin", "places", query],
    queryFn: () => listPlaces(token, query),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const progress = useQuery({
    queryKey: ["admin", "progress"],
    queryFn: () => getProgress(token),
    retry: false,
  });

  const onDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);

  const open = (next: Selection) => {
    if (dirty.current && !confirm("Bỏ thay đổi chưa lưu?")) return;
    dirty.current = false;
    setSelection(next);
    setVersion((v) => v + 1);
  };

  const saved = (place: AdminPlace) => {
    const places = list.data?.places ?? [];
    const index = places.findIndex((p) => p.id === place.id);
    const next = index >= 0 ? places[index + 1] : undefined;
    dirty.current = false;
    open(next ? { place: next } : null);
    client.invalidateQueries({ queryKey: ["admin"] });
    client.invalidateQueries({ queryKey: ["places"] });
  };

  const update = (change: Partial<ListFilter>) =>
    setFilter((f) => ({ ...f, offset: 0, ...change }));

  /** Từ hàng chờ báo cáo hay phần kiểm dữ liệu: mở tab Quán, lọc đúng tên đó. */
  const find = (q: string) => {
    update({ q, area: "", category: "", state: "all" });
    setView("places");
  };

  const error = list.error;
  const total = list.data?.total ?? 0;

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-neutral-200 px-4 py-3">
        <h1 className="font-semibold">Nhập liệu quán</h1>
        <div
          className="flex flex-wrap gap-0.5 rounded-3xl bg-neutral-100 p-1 sm:gap-1"
          role="tablist"
        >
          {(
            [
              ["places", "Quán"],
              ["links", "Link"],
              ["reviews", "Đánh giá"],
              ["suggestions", "Quán mới"],
              ["reports", "Báo cáo"],
              ["metrics", "Số đo"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={view === key}
              onClick={() => {
                if (dirty.current && !confirm("Bỏ thay đổi chưa lưu?")) return;
                dirty.current = false;
                setSelection(null);
                setView(key);
              }}
              className={`min-h-11 min-w-11 rounded-full px-2 text-sm whitespace-nowrap sm:px-3 ${view === key ? "bg-white shadow" : "text-neutral-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {/* Tiến độ nhập chỉ cần ở tab Quán, và chỉ của khu đang chọn: chín khu cùng lúc chiếm
            hết màn điện thoại. Khung các khu chồng nhau nên không cộng gộp. */}
        {view === "places" && progress.data?.filter((p) => p.area === filter.area).map((p) => (
          <div key={p.area} className="text-xs text-neutral-600">
            <div>
              {AREA_NAMES[p.area] ?? p.area}: {p.verified}/{TARGET_PER_AREA} đã
              kiểm tra
            </div>
            <progress
              className="h-1.5 w-40 accent-orange-600"
              max={TARGET_PER_AREA}
              value={p.verified}
            />
            <div>
              {p.with_hours}/{p.total} có giờ · {p.with_tags} có tag
            </div>
            <div>
              Máy: {p.auto_ok} khớp · {p.auto_conflict} sai rõ
            </div>
          </div>
        ))}
        <Link href="/admin/tai-cho" className="flex min-h-11 items-center text-sm font-medium text-orange-700 underline">
          Nhập tại chỗ
        </Link>
        <button
          onClick={onSignOut}
          className="ml-auto min-h-11 text-sm text-neutral-500 underline"
        >
          Thoát
        </button>
      </header>

      {error ? (
        <div className="p-4 text-sm text-red-700">
          {error instanceof ApiError
            ? error.message
            : "Không kết nối được máy chủ."}{" "}
          <button className="underline" onClick={onSignOut}>
            Nhập lại token
          </button>
        </div>
      ) : view === "links" ? (
        <LinkQueue token={token} />
      ) : view === "reviews" ? (
        <ReviewQueue token={token} />
      ) : view === "suggestions" ? (
        <SuggestionQueue token={token} />
      ) : view === "metrics" ? (
        <MetricsPanel token={token} onFind={find} />
      ) : view === "reports" ? (
        <ReportQueue token={token} onFind={find} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-2 md:grid-cols-[360px_minmax(0,1fr)] md:grid-rows-1">
          <section className="flex min-h-0 flex-col border-neutral-200 md:border-r">
            <div className="flex flex-wrap gap-2 border-b border-neutral-100 p-3">
              <select
                aria-label="Khu vực"
                className={SELECT}
                value={filter.area}
                onChange={(e) => update({ area: e.target.value })}
              >
                <option value="">Mọi khu vực</option>
                {Object.entries(AREA_NAMES).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Loại"
                className={SELECT}
                value={filter.category}
                onChange={(e) =>
                  update({ category: e.target.value as ListFilter["category"] })
                }
              >
                <option value="">Mọi loại</option>
                {Object.entries(CATEGORIES).map(([key, c]) => (
                  <option key={key} value={key}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Tình trạng"
                className={SELECT}
                value={filter.state}
                onChange={(e) => update({ state: e.target.value as ListState })}
              >
                {Object.entries(STATES).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                aria-label="Tìm tên"
                placeholder="Tìm tên quán"
                value={filter.q}
                onChange={(e) => update({ q: e.target.value })}
                className={`${SELECT} min-w-0 flex-1`}
              />
              <button
                onClick={() => open({ place: null })}
                className="rounded-lg border border-orange-600 px-3 py-1.5 text-sm text-orange-700"
              >
                + Quán mới
              </button>
            </div>
            <ul className="min-h-0 flex-1 divide-y divide-neutral-100 overflow-y-auto">
              {list.data?.places.map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => open({ place: p })}
                    aria-current={selection?.place?.id === p.id}
                    className={`block w-full px-4 py-2 text-left ${selection?.place?.id === p.id ? "bg-orange-50" : ""}`}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium">{p.name}</span>
                      <AutoBadge place={p} />
                    </span>
                    <span className="block text-xs text-neutral-500">
                      {CATEGORIES[p.category].label} ·{" "}
                      {p.opening_hours ?? "chưa có giờ"}
                      {p.tags.length > 0 && ` · ${p.tags.length} tag`}
                      {p.status !== "open" && " · đã đóng"}
                    </span>
                    {p.address && (
                      <span className="block truncate text-xs text-neutral-400">
                        {p.address}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-neutral-100 px-4 py-2 text-xs">
              <button
                disabled={filter.offset === 0}
                onClick={() =>
                  setFilter((f) => ({ ...f, offset: f.offset - PAGE_SIZE }))
                }
                className="disabled:opacity-30"
              >
                ← Trước
              </button>
              <span>
                {total === 0 ? 0 : filter.offset + 1}–
                {Math.min(filter.offset + PAGE_SIZE, total)} / {total}
              </span>
              <button
                disabled={filter.offset + PAGE_SIZE >= total}
                onClick={() =>
                  setFilter((f) => ({ ...f, offset: f.offset + PAGE_SIZE }))
                }
                className="disabled:opacity-30"
              >
                Sau →
              </button>
            </div>
          </section>

          <section className="min-h-0 overflow-y-auto border-t border-neutral-200 px-4 pt-4 md:border-t-0">
            <div className="max-w-2xl">
              {selection ? (
                <PlaceEditor
                  key={version}
                  token={token}
                  place={selection.place}
                  onSaved={saved}
                  onDirty={onDirty}
                />
              ) : (
                <p className="text-sm text-neutral-500">
                  Chọn một quán trong danh sách để kiểm tra.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
