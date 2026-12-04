"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getMetrics, type Metric } from "@/lib/adminApi";
import { DataCheck } from "./DataCheck";

const WINDOWS: [number, string][] = [
  [7, "7 ngày"],
  [28, "28 ngày"],
  [180, "180 ngày"],
];

const message = (error: unknown) => (error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message);
const number = (value: number) => value.toLocaleString("vi-VN");

function verdict(m: Metric) {
  if (m.value === null) return { text: "Chưa đủ dữ liệu", tone: "bg-neutral-100 text-neutral-700" };
  const met = m.at_most ? m.value <= m.target : m.value >= m.target;
  return met ? { text: "Đạt", tone: "bg-green-100 text-green-900" } : { text: "Chưa đạt", tone: "bg-amber-100 text-amber-900" };
}

/** Chỉ tiêu dừng pilot, kèm cách đếm để không đọc nhầm. */
export function MetricsPanel({ token, onFind }: { token: string; onFind: (name: string) => void }) {
  const [days, setDays] = useState(28);
  const metrics = useQuery({ queryKey: ["admin", "metrics", days], queryFn: () => getMetrics(token, days), retry: false });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-2xl space-y-3">
        <div className="flex items-center gap-3">
          <select aria-label="Khoảng thời gian" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-11 rounded-lg border border-neutral-300 px-3 text-sm">
            {WINDOWS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button className="h-11 rounded-lg border border-neutral-300 px-4 text-sm" onClick={() => void metrics.refetch()}>
            Tính lại
          </button>
        </div>
        {metrics.isError && (
          <p role="alert" className="text-sm text-red-700">
            {message(metrics.error)}
          </p>
        )}
        {metrics.isPending && <p className="text-sm text-neutral-500">Đang tính…</p>}
        {metrics.data?.map((m) => {
          const { text, tone } = verdict(m);
          return (
            <article key={m.key} className="space-y-1 rounded-lg border border-neutral-200 p-3">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-sm font-semibold">{m.label}</h2>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-medium ${tone}`}>{text}</span>
              </div>
              <p className="text-2xl leading-snug font-bold">
                {m.value === null ? "Chưa có" : `${number(m.value)} ${m.unit}`}
                <span className="ml-2 text-sm font-normal text-neutral-500">
                  {m.at_most ? "không quá" : "từ"} {number(m.target)} {m.unit} · {m.required ? "bắt buộc" : "tham khảo"}
                </span>
              </p>
              <p className="text-sm text-neutral-600">{m.detail}</p>
            </article>
          );
        })}
        <DataCheck token={token} onFind={onFind} />
      </div>
    </div>
  );
}
