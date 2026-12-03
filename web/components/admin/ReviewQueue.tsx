"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getPendingPhoto, listReviews, reviewReview, type AdminReview, type LinkStatus } from "@/lib/adminApi";
import { useTags } from "@/lib/useTags";

const STATUS: Record<LinkStatus, string> = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Đã từ chối" };

const message = (error: unknown) => (error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message);

/** Ảnh chưa duyệt chỉ xem được khi kèm token, nên tải về rồi hiện từ bộ nhớ. */
function Photo({ token, name }: { token: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const image = useQuery({ queryKey: ["admin", "photo", name], queryFn: () => getPendingPhoto(token, name), retry: false, staleTime: Infinity });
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

export function ReviewQueue({ token }: { token: string }) {
  const client = useQueryClient();
  const { data: catalog } = useTags();
  const [status, setStatus] = useState<LinkStatus>("pending");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["admin", "reviews", status], queryFn: () => listReviews(token, status), retry: false });

  const decide = async (review: AdminReview, next: "approved" | "rejected") => {
    if (next === "rejected" && review.photos.length && !confirm("Từ chối sẽ xoá hẳn ảnh của đánh giá này. Tiếp tục?")) return;
    setBusy(review.id);
    setError(null);
    try {
      await reviewReview(token, review.id, next);
      client.invalidateQueries({ queryKey: ["admin", "reviews"] });
    } catch (cause) {
      setError(message(cause));
    } finally {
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
          <select aria-label="Trạng thái đánh giá" value={status} onChange={(e) => setStatus(e.target.value as LinkStatus)} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm">
            {Object.entries(STATUS).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
          <span className="text-sm text-neutral-500">{list.data ? `${list.data.total} đánh giá` : ""}</span>
        </div>
        {(error || list.isError) && (
          <p role="alert" className="text-sm text-red-700">
            {error ?? message(list.error)}
          </p>
        )}
        {list.isPending && <p className="text-sm text-neutral-500">Đang tải…</p>}
        {list.data?.reviews.length === 0 && <p className="text-sm text-neutral-500">Không có đánh giá nào ở mục này.</p>}
        {list.data?.reviews.map((review) => (
          <article key={review.id} className="space-y-2 rounded-lg border border-neutral-200 p-3">
            <h2 className="font-semibold">{review.place_name}</h2>
            <p className="text-sm text-neutral-600">
              {review.rating}/5 sao · {review.author_name ?? "Ẩn danh"} · {new Date(review.created_at).toLocaleString("vi-VN")}
              {review.verified && " · gửi tại quán"}
            </p>
            {review.text && <p className="text-sm break-words whitespace-pre-line">{review.text}</p>}
            {review.tags.length > 0 && <p className="text-sm text-neutral-500">Đặc điểm: {review.tags.map(label).join(", ")}</p>}
            {review.photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {review.photos.map((name) => (
                  <Photo key={name} token={token} name={name} />
                ))}
              </div>
            )}
            <div className="flex gap-2">
              {status !== "approved" && (
                <button disabled={busy === review.id} onClick={() => decide(review, "approved")} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                  Duyệt
                </button>
              )}
              {status !== "rejected" && (
                <button disabled={busy === review.id} onClick={() => decide(review, "rejected")} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm disabled:opacity-50">
                  {status === "approved" ? "Gỡ xuống" : "Từ chối"}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
