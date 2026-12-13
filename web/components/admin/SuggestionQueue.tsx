"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { decideSuggestion, getSuggestionPhoto, listSuggestions, type AdminSuggestion, type LinkStatus } from "@/lib/adminApi";
import { useTags } from "@/lib/useTags";

const STATUS: Record<LinkStatus, string> = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Đã từ chối" };
const KIND = { cafe: "Cafe", restaurant: "Quán ăn", other: "Loại khác" };
/** Loại thật khi duyệt một nơi người dùng tự ghi loại. */
const REAL: Record<string, string> = { convenience: "Tiện lợi / tạp hóa", fuel: "Trạm xăng", pharmacy: "Hiệu thuốc", restaurant: "Quán ăn", cafe: "Cafe", photobooth: "Photobooth", hospital: "Bệnh viện" };

const message = (error: unknown) => (error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message);

/** Ảnh chưa duyệt chỉ xem được khi kèm token, nên tải về rồi hiện từ bộ nhớ. */
function Photo({ token, name }: { token: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const image = useQuery({ queryKey: ["admin", "suggestion-photo", name], queryFn: () => getSuggestionPhoto(token, name), retry: false, staleTime: Infinity });
  useEffect(() => {
    if (!image.data) return;
    const next = URL.createObjectURL(image.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image.data]);
  if (image.isError) return <p className="text-xs text-red-700">Không tải được ảnh.</p>;
  if (!url) return <div className="size-40 animate-pulse rounded-lg bg-neutral-100" />;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt="Ảnh người dùng gửi" className="size-40 rounded-lg object-cover" />
    </a>
  );
}

/** Quán người dùng đề xuất vì bản đồ chưa có. Duyệt xong mới thành quán, kèm bài đánh giá của họ. */
export function SuggestionQueue({ token }: { token: string }) {
  const client = useQueryClient();
  const { data: catalog } = useTags();
  const [status, setStatus] = useState<LinkStatus>("pending");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [real, setReal] = useState<Record<string, string>>({});
  const list = useQuery({ queryKey: ["admin", "suggestions", status], queryFn: () => listSuggestions(token, status), retry: false });

  const decide = async (item: AdminSuggestion, next: "approved" | "rejected", sameAs?: string) => {
    if (next === "approved" && !sameAs && item.category === "other" && !real[item.id]) return setError("Chọn loại thật cho nơi này trước khi duyệt.");
    if (next === "rejected" && item.photos.length && !confirm("Từ chối sẽ xoá hẳn ảnh người dùng gửi. Tiếp tục?")) return;
    setBusy(item.id);
    setError(null);
    try {
      await decideSuggestion(token, item.id, next, sameAs, item.category === "other" ? real[item.id] : undefined);
    } catch (cause) {
      setError(message(cause));
    } finally {
      client.invalidateQueries({ queryKey: ["admin", "suggestions"] });
      setBusy(null);
    }
  };

  const label = (key: string) =>
    Object.values(catalog ?? {})
      .flatMap((groups) => groups ?? [])
      .flatMap((g) => g.tags)
      .find((t) => t.key === key)?.label ?? key;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Trạng thái quán đề xuất" value={status} onChange={(e) => setStatus(e.target.value as LinkStatus)} className="h-11 rounded-lg border border-neutral-300 px-3 text-sm">
            {Object.entries(STATUS).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
          <span className="text-sm text-neutral-500">{list.data ? `${list.data.length} quán` : ""}</span>
        </div>
        {(error || list.isError) && (
          <p role="alert" className="text-sm text-red-700">
            {error ?? message(list.error)}
          </p>
        )}
        {list.isPending && <p className="text-sm text-neutral-500">Đang tải…</p>}
        {list.data?.length === 0 && <p className="text-sm text-neutral-500">Không có quán nào ở mục này.</p>}
        {list.data?.map((item) => (
          <article key={item.id} className="space-y-2 rounded-lg border border-neutral-200 p-3">
            <h2 className="font-semibold">{item.name}</h2>
            <p className="text-sm text-neutral-600">
              {KIND[item.category]}{item.kind_note ? ` (${item.kind_note})` : ""} · {item.rating}/5 sao · {item.author_name ?? "Ẩn danh"} · {new Date(item.created_at).toLocaleString("vi-VN")}
            </p>
            <p className="text-sm text-neutral-600">
              Toạ độ{" "}
              <a className="underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${item.lat}&mlon=${item.lng}#map=19/${item.lat}/${item.lng}`}>
                {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
              </a>
              {item.address && ` · ${item.address}`}
            </p>
            {item.opening_hours && <p className="text-sm">Giờ mở: {item.opening_hours}</p>}
            {item.contact && <p className="text-sm break-words">Liên lạc người gửi: {item.contact}</p>}
            {item.purpose_note && <p className="text-sm break-words">Hợp với (người gửi ghi): {item.purpose_note}</p>}
            {item.criteria && Object.keys(item.criteria).length > 0 && (
              <p className="text-sm">
                Khen: {Object.entries(item.criteria).filter(([, good]) => good).length} tiêu chí · Chê: {Object.entries(item.criteria).filter(([, good]) => !good).length} tiêu chí
              </p>
            )}
            {item.signals.length > 0 && (
              <ul aria-label="Cần để ý" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {item.signals.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
            {item.similar.length > 0 && (
              <div className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
                <p className="font-medium">Gần đó đã có quán cùng tên. Nếu là một thì chọn quán đó, bài đánh giá sẽ vào quán có sẵn:</p>
                <ul className="mt-1 space-y-1">
                  {item.similar.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1">
                        {s.name} · cách {s.meters} m{s.address ? ` · ${s.address}` : ""}
                      </span>
                      {status === "pending" && (
                        <button disabled={busy === item.id} onClick={() => decide(item, "approved", s.id)} className="h-11 rounded-lg border border-sky-300 bg-white px-3 text-sm disabled:opacity-50">
                          Là quán này
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {item.text && <p className="text-sm break-words whitespace-pre-line">{item.text}</p>}
            {item.tags.length > 0 && <p className="text-sm text-neutral-500">Hợp với: {item.tags.map(label).join(", ")}</p>}
            {item.photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {item.photos.map((name) => (
                  <Photo key={name} token={token} name={name} />
                ))}
              </div>
            )}
            {status === "pending" && item.category === "other" && (
              <label className="flex flex-wrap items-center gap-2 text-sm">
                Loại thật:
                <select value={real[item.id] ?? ""} onChange={(e) => setReal((r) => ({ ...r, [item.id]: e.target.value }))} className="h-11 rounded-lg border border-neutral-300 px-3 text-sm">
                  <option value="">Chọn loại…</option>
                  {Object.entries(REAL).map(([key, text]) => (
                    <option key={key} value={key}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {status === "pending" && (
              <div className="flex gap-2">
                <button disabled={busy === item.id} onClick={() => decide(item, "approved")} className="h-11 rounded-lg bg-orange-600 px-5 text-sm font-medium text-white disabled:opacity-50">
                  Duyệt thành quán mới
                </button>
                <button disabled={busy === item.id} onClick={() => decide(item, "rejected")} className="h-11 rounded-lg border border-neutral-300 px-5 text-sm disabled:opacity-50">
                  Từ chối
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
