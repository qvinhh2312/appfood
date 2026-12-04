"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getPendingPhoto, listReviews, reviewReview, setTeamMember, type AdminReview, type LinkStatus } from "@/lib/adminApi";
import { getCriteria } from "@/lib/reviews";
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

/** Đánh giá của đội khảo sát được ghi nhãn và không tính vào chỉ tiêu pilot. */
function Team({ token }: { token: string }) {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const mark = async (team: boolean) => {
    try {
      await setTeamMember(token, email.trim(), team);
      setNote(team ? "Đã đánh dấu là đội khảo sát." : "Đã bỏ nhãn đội khảo sát.");
    } catch (cause) {
      setNote(message(cause));
    }
  };
  return (
    <details className="rounded-lg border border-neutral-200 px-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Tài khoản đội khảo sát</summary>
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <input type="email" aria-label="Email tài khoản" placeholder="Email tài khoản" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 text-base" />
        <button disabled={!email.trim()} onClick={() => mark(true)} className="h-11 rounded-lg bg-orange-600 px-4 text-sm font-medium text-white disabled:opacity-50">
          Đánh dấu
        </button>
        <button disabled={!email.trim()} onClick={() => mark(false)} className="h-11 rounded-lg border border-neutral-300 px-4 text-sm disabled:opacity-50">
          Bỏ nhãn
        </button>
        {note && <p role="status" className="w-full text-sm">{note}</p>}
      </div>
    </details>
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
      await reviewReview(token, review, next);
    } catch (cause) {
      setError(message(cause));
    } finally {
      client.invalidateQueries({ queryKey: ["admin", "reviews"] });
      setBusy(null);
    }
  };

  const criteria = useQuery({
    queryKey: ["admin", "criteria"],
    queryFn: async () => (await Promise.all([getCriteria("restaurant"), getCriteria("cafe")])).flatMap((s) => s.criteria),
    staleTime: Infinity,
  });
  const ticked = (review: AdminReview, good: boolean) =>
    Object.entries(review.criteria ?? {})
      .filter(([, liked]) => liked === good)
      .map(([code]) => criteria.data?.find((c) => c.code === code)?.label ?? code)
      .join(", ");

  const label = (key: string) =>
    Object.values(catalog ?? {})
      .flatMap((groups) => groups ?? [])
      .flatMap((g) => g.tags)
      .find((t) => t.key === key)?.label ?? key;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Trạng thái đánh giá" value={status} onChange={(e) => setStatus(e.target.value as LinkStatus)} className="h-11 rounded-lg border border-neutral-300 px-3 text-sm">
            {Object.entries(STATUS).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
          <span className="text-sm text-neutral-500">{list.data ? `${list.data.total} đánh giá` : ""}</span>
        </div>
        <Team token={token} />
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
            {review.signals.length > 0 && (
              <ul aria-label="Cần để ý" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {review.signals.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
            {review.text && <p className="text-sm break-words whitespace-pre-line">{review.text}</p>}
            {ticked(review, true) && <p className="text-sm">Khen: {ticked(review, true)}</p>}
            {ticked(review, false) && <p className="text-sm">Chê: {ticked(review, false)}</p>}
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
                <button disabled={busy === review.id} onClick={() => decide(review, "approved")} className="h-11 rounded-lg bg-orange-600 px-5 text-sm font-medium text-white disabled:opacity-50">
                  Duyệt
                </button>
              )}
              {status !== "rejected" && (
                <button disabled={busy === review.id} onClick={() => decide(review, "rejected")} className="h-11 rounded-lg border border-neutral-300 px-5 text-sm disabled:opacity-50">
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
