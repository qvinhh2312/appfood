import { Check, CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { AdminPlace, AutoCheck } from "@/lib/adminApi";

const STATUS = {
  ok: { label: "Máy thấy khớp", tone: "border-green-700 text-green-800" },
  review: { label: "Máy chưa chắc", tone: "border-amber-700 text-amber-800" },
  conflict: { label: "Máy thấy sai", tone: "border-red-700 text-red-800" },
} as const;

const LEVEL = {
  ok: { Icon: Check, label: "Khớp", tone: "text-green-800" },
  warn: { Icon: TriangleAlert, label: "Cần xem", tone: "text-amber-800" },
  fail: { Icon: CircleAlert, label: "Sai", tone: "text-red-700" },
  info: { Icon: Info, label: "Ghi chú", tone: "text-neutral-600" },
} as const;

/** Nhãn nhỏ cạnh tên quán trong danh sách. Màu luôn kèm chữ. */
export function AutoBadge({ place }: { place: AdminPlace }) {
  if (!place.auto_status || place.verified_at) return null;
  const status = STATUS[place.auto_status];
  return (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-xs whitespace-nowrap ${status.tone}`}
    >
      {status.label}
      {/* Điểm cao vẫn có thể sai rõ (một lỗi là đủ), nên không ghi điểm cạnh "thấy sai". */}
      {place.auto_status !== "conflict" && ` · ${place.auto_score}`}
    </span>
  );
}

const ORDER: AutoCheck["level"][] = ["fail", "warn", "ok", "info"];

/** Kết quả máy đối chiếu nguồn, đặt trên form để người kiểm biết nhìn vào đâu trước. */
export function AutoChecks({ place }: { place: AdminPlace }) {
  if (!place.auto_status) return null;
  const status = STATUS[place.auto_status];
  const checks = [...(place.auto_checks ?? [])].sort(
    (a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level),
  );
  return (
    <section
      aria-label="Máy tự kiểm"
      className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5"
    >
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className={`font-medium ${status.tone.split(" ")[1]}`}>
          {status.label}
        </span>
        <span className="text-neutral-600">
          {place.auto_score}/100 điểm tin cậy
          {place.auto_checked_at &&
            ` · kiểm ${new Date(place.auto_checked_at).toLocaleDateString("vi-VN")}`}
        </span>
      </p>
      <ul className="mt-1.5 space-y-1">
        {checks.map((c, i) => {
          const level = LEVEL[c.level];
          return (
            <li key={i} className={`flex gap-1.5 text-sm ${level.tone}`}>
              <level.Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="sr-only">{level.label}: </span>
                {c.text}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1.5 text-xs text-neutral-500">
        Máy chỉ so tên, loại, toạ độ và địa chỉ với nguồn khác. Giờ mở cửa và
        đặc điểm vẫn cần người kiểm.
      </p>
    </section>
  );
}
