"use client";

import { cycle, emptyCriteria, levelOf, type Criteria, type Level } from "@/lib/criteria";
import { formatDistance } from "@/lib/geo";
import { arrivalText } from "@/lib/suggestions";
import { useTags } from "@/lib/useTags";

const STYLE: Record<Level, string> = {
  none: "border-neutral-200 bg-white",
  preferred: "border-orange-500 bg-orange-100 text-orange-900",
  required: "border-orange-600 bg-orange-600 text-white",
  excluded: "border-red-300 bg-red-50 text-red-800 line-through",
};
const LEVEL_NAME: Record<Level, string> = {
  none: "không quan tâm",
  preferred: "ưu tiên",
  required: "bắt buộc",
  excluded: "loại trừ",
};

type Props = {
  criteria: Criteria;
  busy: boolean;
  onChange: (criteria: Criteria) => void;
  onSearch: (criteria: Criteria) => void;
};

export function CriteriaForm({ criteria, busy, onChange, onSearch }: Props) {
  const catalog = useTags();
  const groups = catalog.data?.[criteria.category] ?? [];

  return (
    <div className="rounded-xl border border-neutral-200 p-3">
      <div className="flex gap-1.5">
        {(["restaurant", "cafe"] as const).map((category) => (
          <button
            key={category}
            type="button"
            aria-pressed={criteria.category === category}
            onClick={() => criteria.category !== category && onChange(emptyCriteria(category))}
            className={`rounded-full px-3 py-1 text-sm ${
              criteria.category === category ? "bg-neutral-900 text-white" : "bg-neutral-100"
            }`}
          >
            {category === "cafe" ? "Cafe" : "Quán ăn"}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        Chạm 1 lần: <span className={`rounded border px-1 ${STYLE.preferred}`}>ưu tiên</span>, 2
        lần: <span className={`rounded border px-1 ${STYLE.required}`}>bắt buộc</span>, 3 lần: bỏ.
      </p>

      {catalog.isError && <p className="mt-2 text-sm text-red-700">Không tải được tiêu chí.</p>}
      {groups.map((group, index) => {
        const chosen = group.tags.filter((t) => levelOf(criteria, t.key) !== "none").length;
        return (
          <details key={`${criteria.category}-${group.label}`} open={index < 2 || chosen > 0}>
            <summary className="cursor-pointer py-1.5 text-sm font-medium">
              {group.label}
              {chosen > 0 && <span className="text-orange-700"> ({chosen})</span>}
            </summary>
            <div className="flex flex-wrap gap-1.5 pb-1">
              {group.tags.map((tag) => {
                const level = levelOf(criteria, tag.key);
                return (
                  <button
                    key={tag.key}
                    type="button"
                    aria-label={`${tag.label}: ${LEVEL_NAME[level]}`}
                    onClick={() => onChange(cycle(criteria, tag.key))}
                    className={`rounded-full border px-2.5 py-1 text-sm ${STYLE[level]}`}
                  >
                    {tag.label}
                  </button>
                );
              })}
            </div>
          </details>
        );
      })}

      <label className="mt-2 flex items-center gap-2 text-sm">
        Giờ đến
        <input
          type="time"
          value={criteria.arrive_at ?? ""}
          onChange={(e) => onChange({ ...criteria, arrive_at: e.target.value || null })}
          className="rounded border border-neutral-300 px-2 py-1"
        />
        <span className="text-xs text-neutral-500">(trống = bây giờ)</span>
      </label>
      {criteria.arrive_date && (
        <button
          type="button"
          className="mt-1 block text-xs underline"
          onClick={() => onChange({ ...criteria, arrive_date: null })}
        >
          Tìm cho {arrivalText(null, criteria.arrive_date)} (bỏ)
        </button>
      )}
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={criteria.open_now}
          onChange={(e) => onChange({ ...criteria, open_now: e.target.checked })}
        />
        Ẩn quán chưa rõ giờ mở cửa
      </label>
      {criteria.radius_m && (
        <button
          type="button"
          className="mt-1 text-xs underline"
          onClick={() => onChange({ ...criteria, radius_m: null })}
        >
          Đang thu hẹp còn {formatDistance(criteria.radius_m)} (bỏ)
        </button>
      )}
      {criteria.name_query && (
        <button
          type="button"
          className="mt-1 block text-xs underline"
          onClick={() => onChange({ ...criteria, name_query: null })}
        >
          Tên có chữ “{criteria.name_query}” (bỏ)
        </button>
      )}

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onSearch(criteria)}
          className="rounded-lg bg-orange-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Tìm
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSearch(emptyCriteria(criteria.category))}
          className="rounded-lg px-3 py-2 text-sm text-neutral-600 underline disabled:opacity-40"
        >
          Bỏ qua, gợi ý luôn
        </button>
      </div>
    </div>
  );
}
