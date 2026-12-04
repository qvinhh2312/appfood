"use client";

import { useQuery } from "@tanstack/react-query";
import { Camera, LogIn, MapPinCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { TagCatalog } from "@/lib/api";
import type { LatLng } from "@/lib/distance";
import { tagLabel, type Row } from "@/lib/explore";
import { record } from "@/lib/me";
import { getReviews, MAX_PHOTOS, photoUrl, sendReview, shrink, type Review } from "@/lib/reviews";
import { AccountDialog, type Section } from "./AccountDialog";
import { Avatar } from "./Avatar";
import { formatRating, HalfStar, Rating, Stars } from "./Stars";

type Props = {
  row: Row;
  catalog: TagCatalog | undefined;
  locate: () => Promise<LatLng>;
  /** Mở trang của người viết (chỉ ai để công khai). */
  onPerson?: (id: string) => void;
};

const WORDS = ["", "Tệ", "Chưa ổn", "Tạm được", "Ngon, đáng đi", "Mê luôn"];
const FIELD = "w-full rounded-lg border border-input bg-card px-3 text-base";

export function Reviews({ row, catalog, locate, onPerson }: Props) {
  const [writing, setWriting] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const account = useAccount();
  const [signIn, setSignIn] = useState<Section | null>(null);
  const reviews = useQuery({ queryKey: ["reviews", row.id], queryFn: () => getReviews(row.id) });

  return (
    <section aria-label="Đánh giá" className="space-y-3 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-heading text-xl font-semibold">Đánh giá tại quán</h3>
        {row.rating !== null && (
          <span className="text-sm">
            <Rating value={row.rating} count={row.reviews} />
          </span>
        )}
      </div>
      {sent ? (
        <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
          {sent}
        </p>
      ) : account ? (
        <button type="button" onClick={() => setWriting(true)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 border-dashed border-input px-3 text-left hover:bg-muted">
          <Avatar name={account.name} className="size-9 text-base" />
          <span className="flex-1">
            <span className="block text-base font-semibold">Bạn thấy sao?</span>
            <span className="block text-sm text-muted-foreground">Chấm sao, viết vài câu, gửi ảnh</span>
          </span>
          <Camera aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        </button>
      ) : (
        <div className="space-y-1">
          <Button variant="outline" className="h-12 w-full gap-2 text-base" onClick={() => setSignIn("login")}>
            <LogIn aria-hidden className="size-5" /> Đăng nhập để đánh giá
          </Button>
          <p className="text-sm text-muted-foreground">Mỗi tài khoản một đánh giá cho một quán, để số sao đáng tin.</p>
        </div>
      )}
      {reviews.isPending && <p className="text-sm text-muted-foreground">Đang tải đánh giá…</p>}
      {reviews.isError && (
        <p className="text-sm text-muted-foreground">
          Chưa tải được đánh giá.{" "}
          <button type="button" className="h-11 font-medium text-link underline" onClick={() => reviews.refetch()}>
            Thử lại
          </button>
        </p>
      )}
      {reviews.data?.length === 0 && <p className="text-sm text-muted-foreground">Chưa có đánh giá nào. Bạn ăn rồi thì kể mọi người nghe nhé.</p>}
      <ul className="space-y-4">
        {reviews.data?.map((review) => (
          <ReviewItem key={review.id} review={review} catalog={catalog} onPhoto={setZoom} onPerson={onPerson} />
        ))}
      </ul>

      {writing && account && (
        <ReviewForm
          row={row}
          catalog={catalog}
          locate={locate}
          onClose={() => setWriting(false)}
          onSent={(message) => {
            setWriting(false);
            setSent(message);
          }}
        />
      )}
      {signIn && <AccountDialog section={account ? null : signIn} onSection={setSignIn} onPlace={() => {}} />}
      <Dialog open={zoom !== null} onOpenChange={(open) => !open && setZoom(null)}>
        <DialogContent showCloseButton={false} className="max-h-[92dvh] gap-2 rounded-3xl p-2 sm:max-w-2xl">
          <DialogTitle className="sr-only">Ảnh tại {row.name}</DialogTitle>
          <DialogDescription className="sr-only">Ảnh do người đánh giá gửi.</DialogDescription>
          {zoom && <img src={photoUrl(zoom)} alt={`Ảnh tại ${row.name}`} className="max-h-[76dvh] w-full rounded-xl object-contain" />}
          <DialogClose asChild>
            <Button className="h-12 text-base">Đóng ảnh</Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </section>
  );
}

type ItemProps = { review: Review; catalog: TagCatalog | undefined; onPhoto: (name: string) => void; onPerson?: (id: string) => void };

function ReviewItem({ review, catalog, onPhoto, onPerson }: ItemProps) {
  const name = review.author_name ?? "Ẩn danh";
  const id = review.author_id;
  const who = (
    <>
      <Avatar name={name} className="size-9 text-base" />
      <span className="min-w-0 text-left">
        <span className={`block truncate text-base font-semibold ${id && onPerson ? "underline decoration-pink decoration-2 underline-offset-4" : ""}`}>{name}</span>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <Stars value={review.rating} /> {new Date(review.created_at).toLocaleDateString("vi-VN")}
        </span>
      </span>
    </>
  );
  return (
    <li className="space-y-1.5">
      {id && onPerson ? (
        <button type="button" onClick={() => onPerson(id)} className="flex min-h-12 max-w-full items-center gap-2.5 rounded-xl">
          {who}
        </button>
      ) : (
        <div className="flex items-center gap-2.5">{who}</div>
      )}
      {review.verified && (
        <p className="flex items-center gap-1 text-sm font-medium text-open">
          <MapPinCheck aria-hidden className="size-4" /> Gửi tại quán
        </p>
      )}
      {review.text && <p className="text-sm break-words whitespace-pre-line">{review.text}</p>}
      {review.tags.length > 0 && <p className="text-sm text-muted-foreground">{review.tags.map((t) => tagLabel(catalog, t)).join(", ")}</p>}
      {review.photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {review.photos.map((name, i) => (
            <button key={name} type="button" className="shrink-0" onClick={() => onPhoto(name)} aria-label={`Xem ảnh ${i + 1}`}>
              <img src={photoUrl(name)} alt="" loading="lazy" className="size-24 rounded-xl object-cover" />
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

type FormProps = Props & { onClose: () => void; onSent: (message: string) => void };

function ReviewForm({ row, catalog, locate, onClose, onSent }: FormProps) {
  const account = useAccount();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [author, setAuthor] = useState(account?.name ?? "");
  const [tags, setTags] = useState<string[]>([]);
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [atPlace, setAtPlace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups = catalog?.[row.kind] ?? [];

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (files: FileList | null) => {
    const picked = Array.from(files ?? []);
    if (!picked.length) return;
    setError(picked.length > MAX_PHOTOS - photos.length ? `Mỗi đánh giá tối đa ${MAX_PHOTOS} ảnh.` : null);
    const next = await Promise.all(
      picked.slice(0, MAX_PHOTOS - photos.length).map(async (file) => {
        const blob = await shrink(file);
        return { blob, url: URL.createObjectURL(blob) };
      }),
    );
    setPhotos((list) => [...list, ...next].slice(0, MAX_PHOTOS));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!rating) return setError("Bạn chấm mấy sao đã nhé.");
    setBusy(true);
    setError(null);
    try {
      let at: LatLng | null = null;
      let note = "";
      if (atPlace) at = await locate().catch(() => ((note = " Chưa lấy được vị trí nên không gắn nhãn tại quán."), null));
      const { verified } = await sendReview(row.id, { rating, text, author, tags, photos: photos.map((p) => p.blob), at });
      record(row.id, "rated", true, Math.max(1, Math.round(rating))).catch(() => {});
      if (atPlace && at && !verified) note = " Bạn đang cách quán hơi xa nên không gắn nhãn tại quán.";
      onSent(`Đã gửi, cảm ơn bạn! Đánh giá sẽ hiện sau khi được duyệt.${note}`);
    } catch (failed) {
      const message = (failed as Error).message;
      setError(message === "Failed to fetch" ? "Không kết nối được máy chủ." : message);
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[92dvh] gap-3 overflow-y-auto rounded-3xl sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <DialogTitle className="font-heading text-2xl leading-tight font-bold">Đánh giá {row.name}</DialogTitle>
            <DialogDescription>
              Hiện lên sau khi được duyệt. Bạn xem lại được trong hồ sơ.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <Button variant="ghost" className="-mt-1 -mr-1 size-11" aria-label="Đóng" disabled={busy}>
              <X className="size-5" />
            </Button>
          </DialogClose>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <fieldset>
            <legend className="text-sm font-semibold">Bạn chấm mấy sao?</legend>
            <div className="flex flex-wrap items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={rating === n ? `${n} sao, chạm lại để còn ${formatRating(n - 0.5)} sao` : `${n} sao`}
                  aria-pressed={Math.ceil(rating) === n}
                  onClick={() => setRating(rating === n ? n - 0.5 : n)}
                  className="flex size-11 shrink-0 items-center justify-center rounded-lg"
                >
                  <HalfStar fill={rating - n + 1} className="size-9" />
                </button>
              ))}
              <span className="ml-1 text-sm font-medium" aria-live="polite">
                {rating > 0 && `${formatRating(rating)} sao, ${WORDS[Math.max(1, Math.floor(rating))].toLowerCase()}`}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">Chạm lại ngôi sao vừa chọn để chấm nửa sao.</p>
          </fieldset>

          <div className="space-y-2">
            <p className="text-sm font-semibold">Ảnh tại quán (tối đa {MAX_PHOTOS})</p>
            <div className="flex flex-wrap gap-2">
              {photos.map((p, i) => (
                <div key={p.url} className="relative">
                  <img src={p.url} alt={`Ảnh đã chọn ${i + 1}`} className="size-20 rounded-xl object-cover" />
                  <button
                    type="button"
                    aria-label={`Bỏ ảnh ${i + 1}`}
                    onClick={() => {
                      URL.revokeObjectURL(p.url);
                      setPhotos((list) => list.filter((x) => x !== p));
                    }}
                    className="absolute top-0 right-0 flex size-11 items-start justify-end p-1"
                  >
                    <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-background">
                      <X aria-hidden className="size-4" />
                    </span>
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <label className="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-muted-foreground text-sm focus-within:outline-2 focus-within:outline-ring">
                  <Camera aria-hidden className="size-6" /> Thêm
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    aria-label="Thêm ảnh"
                    onChange={(e) => {
                      add(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <label className="block space-y-1 text-sm font-semibold">
            Bạn thấy sao? (không bắt buộc)
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} placeholder="Món ngon, chỗ ngồi, giá cả…" className={`${FIELD} py-2 font-normal`} />
          </label>
          <p className="-mt-3 text-sm text-pretty text-muted-foreground">Được duyệt thì chữ bạn viết được gửi tới AI bên ngoài để chấm điểm từng tiêu chí. Đừng ghi thông tin riêng.</p>

          {groups.length > 0 && (
            <details>
              <summary className="flex h-11 cursor-pointer items-center text-sm font-semibold">
                Quán có gì? Chọn đặc điểm{tags.length > 0 && ` (đã chọn ${tags.length})`}
              </summary>
              <ToggleGroup type="multiple" value={tags} onValueChange={(v) => setTags(v.slice(0, 12))} className="flex w-full flex-wrap justify-start gap-2" spacing={2}>
                {groups.flatMap((g) => g.tags).map((tag) => (
                  <ToggleGroupItem key={tag.key} value={tag.key} variant="outline" className="h-11 px-3 data-[state=on]:bg-sign data-[state=on]:text-sign-foreground">
                    {tag.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </details>
          )}

          <label className="block space-y-1 text-sm font-semibold">
            Tên hiển thị (không bắt buộc)
            <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={40} placeholder="Để trống là tên tài khoản" className={`${FIELD} h-11 font-normal`} />
          </label>

          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" checked={atPlace} onChange={(e) => setAtPlace(e.target.checked)} className="mt-0.5 size-5 accent-primary" />
            <span>
              <span className="font-semibold">Mình đang ở quán</span>
              <span className="block text-muted-foreground">So vị trí của bạn với quán để gắn nhãn “Gửi tại quán”. Toạ độ không được lưu.</span>
            </span>
          </label>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={busy}>
            {busy ? "Đang gửi…" : "Gửi đánh giá"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
