"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { savePlace, type AdminPlace, type PlaceInput, type Status } from "@/lib/adminApi";
import { CATEGORIES, type Category } from "@/lib/api";
import { parseLatLng } from "@/lib/geo";
import { useTags } from "@/lib/useTags";
import { AutoChecks } from "./AutoChecks";

const HOUR_PRESETS = ["24/7", "06:00-22:00", "07:00-22:30", "08:00-23:00", "10:00-14:00, 17:00-22:00"];
const STATUSES: Record<Status, string> = {
  open: "Đang hoạt động",
  closed_temp: "Tạm đóng cửa",
  closed_perm: "Đã đóng hẳn",
};
const FIELD = "mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm";

function initial(place: AdminPlace | null) {
  return {
    name: place?.name ?? "",
    category: (place?.category ?? "restaurant") as Category,
    address: place?.address ?? "",
    hours: place?.opening_hours ?? "",
    location: place ? `${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}` : "",
    status: (place?.status ?? "open") as Status,
    tags: [...(place?.tags ?? [])].sort(),
  };
}

type Props = {
  token: string;
  /** null = thêm quán mới */
  place: AdminPlace | null;
  onSaved: (place: AdminPlace) => void;
  onDirty: (dirty: boolean) => void;
};

export function PlaceEditor({ token, place, onSaved, onDirty }: Props) {
  const [before] = useState(() => initial(place));
  const [form, setForm] = useState(before);
  const catalog = useTags();
  const groups = catalog.data?.[form.category] ?? [];
  const location = parseLatLng(form.location);
  const dirty = JSON.stringify(form) !== JSON.stringify(before);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const input = (): PlaceInput => {
    // Chỉ gửi trường đã đổi để không khoá nhầm trường khỏi lần đồng bộ OSM sau.
    const changed = (key: keyof typeof form) =>
      !place || JSON.stringify(form[key]) !== JSON.stringify(before[key]);
    const allowed = new Set(groups.flatMap((g) => g.tags.map((t) => t.key)));
    return {
      ...(changed("name") && { name: form.name }),
      ...(changed("category") && { category: form.category }),
      ...(changed("address") && { address: form.address }),
      ...(changed("hours") && { opening_hours: form.hours }),
      ...(changed("location") && location && { location }),
      ...(changed("status") && { status: form.status }),
      ...(changed("tags") && { tags: form.tags.filter((t) => allowed.has(t)) }),
    };
  };

  const save = useMutation({
    mutationFn: () => savePlace(token, place?.id ?? null, input()),
    onSuccess: onSaved,
  });
  const valid = form.name.trim() !== "" && location !== null && catalog.isSuccess;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !save.isPending) save.mutate();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.requestSubmit();
      }}
    >
      {place && <AutoChecks place={place} />}

      <label className="block text-sm font-medium">
        Tên quán
        <input className={FIELD} value={form.name} onChange={(e) => set("name", e.target.value)} />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Loại
          <select
            className={FIELD}
            value={form.category}
            onChange={(e) => set("category", e.target.value as Category)}
          >
            {Object.entries(CATEGORIES).map(([key, c]) => (
              <option key={key} value={key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Trạng thái
          <select
            className={FIELD}
            value={form.status}
            onChange={(e) => set("status", e.target.value as Status)}
          >
            {Object.entries(STATUSES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block text-sm font-medium">
        Địa chỉ
        <input
          className={FIELD}
          value={form.address}
          onChange={(e) => set("address", e.target.value)}
        />
      </label>

      <label className="block text-sm font-medium">
        Toạ độ (vĩ độ, kinh độ)
        <input
          className={FIELD}
          value={form.location}
          placeholder="21.036800, 105.782600"
          onChange={(e) => set("location", e.target.value)}
        />
        {location && (
          <a
            className="mt-1 inline-block text-xs font-normal text-orange-700 underline"
            href={`https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=19/${location.lat}/${location.lng}`}
            target="_blank"
            rel="noreferrer"
          >
            Xem vị trí trên bản đồ
          </a>
        )}
        {form.location && !location && (
          <span className="text-xs font-normal text-red-700">Toạ độ không hợp lệ</span>
        )}
      </label>

      <div>
        <label className="block text-sm font-medium">
          Giờ mở cửa
          <input
            className={FIELD}
            value={form.hours}
            placeholder="07:00-22:00; Su off (để trống nếu chưa biết)"
            onChange={(e) => set("hours", e.target.value)}
          />
        </label>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {HOUR_PRESETS.map((h) => (
            <button
              type="button"
              key={h}
              onClick={() => set("hours", h)}
              className="rounded-full border border-neutral-200 px-2.5 py-1 text-xs"
            >
              {h}
            </button>
          ))}
        </div>
      </div>

      {groups.map((group) => (
        <fieldset key={group.label}>
          <legend className="text-sm font-medium">{group.label}</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {group.tags.map((tag) => {
              const on = form.tags.includes(tag.key);
              return (
                <button
                  type="button"
                  key={tag.key}
                  aria-pressed={on}
                  onClick={() =>
                    set(
                      "tags",
                      on
                        ? form.tags.filter((t) => t !== tag.key)
                        : [...form.tags, tag.key].sort(),
                    )
                  }
                  className={`rounded-full border px-3 py-1 text-sm ${
                    on ? "border-orange-600 bg-orange-600 text-white" : "border-neutral-200"
                  }`}
                >
                  {tag.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className="sticky bottom-0 border-t border-neutral-100 bg-white py-3">
        {save.isError && <p className="mb-2 text-sm text-red-700">{save.error.message}</p>}
        <button
          type="submit"
          disabled={!valid || save.isPending}
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {!place ? "Thêm quán" : dirty ? "Lưu và sang quán kế" : "Xác nhận đã đúng"}
        </button>
        <span className="ml-3 text-xs text-neutral-500">Ctrl + Enter</span>
      </div>
    </form>
  );
}
