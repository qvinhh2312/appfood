"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Flag, LogIn, MapPinCheck, Pencil, Send, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { TagCatalog } from "@/lib/api";
import type { LatLng } from "@/lib/distance";
import { tagLabel, type Row } from "@/lib/explore";
import { record } from "@/lib/me";
import {
  getCriteria,
  getMyReview,
  getProfile,
  getReviews,
  INVITE_KEY,
  inviteUrl,
  isPriceGroup,
  MAX_PHOTOS,
  ordered,
  photoUrl,
  rated,
  sendReview,
  setHelpful,
  shrink,
  type CriteriaSet,
  type MyReview,
  type PlaceProfile,
  type Review,
  type ReviewOrder,
} from "@/lib/reviews";
import { AccountDialog, type Section } from "./AccountDialog";
import { Avatar } from "./Avatar";
import { ReportDialog } from "./ReportDialog";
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
const ORDERS: { key: ReviewOrder; label: string }[] = [
  { key: "helpful", label: "Hữu ích nhất" },
  { key: "newest", label: "Mới nhất" },
  { key: "high", label: "Sao cao" },
  { key: "low", label: "Sao thấp" },
];

export function Reviews({ row, catalog, locate, onPerson }: Props) {
  const [writing, setWriting] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const account = useAccount();
  const [signIn, setSignIn] = useState<Section | null>(null);
  const reviews = useQuery({ queryKey: ["reviews", row.id, account?.id], queryFn: () => getReviews(row.id) });
  const [reporting, setReporting] = useState<string | null>(null);
  const client = useQueryClient();
  const criteria = useCriteria(row.kind);
  const profile = useQuery({ queryKey: ["profile", row.id], queryFn: () => getProfile(row.id) });
  const [order, setOrder] = useState<ReviewOrder>("helpful");
  const [failed, setFailed] = useState<string | null>(null);
  const helpful = async (review: Review) => {
    if (!account) return setSignIn("login");
    setFailed(null);
    try {
      await setHelpful(review.id, !review.helped);
      await client.invalidateQueries({ queryKey: ["reviews", row.id] });
    } catch (error) {
      setFailed(error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message);
    }
  };
  const mine = useQuery({ queryKey: ["reviews-mine", row.id, account?.id], queryFn: () => getMyReview(row.id), enabled: !!account });
  const [invited, setInvited] = useState(() => typeof window !== "undefined" && sessionStorage.getItem(INVITE_KEY) === row.id);
  const done = () => {
    sessionStorage.removeItem(INVITE_KEY);
    setInvited(false);
  };
  // Người được nhờ đã đăng nhập: mở form ngay, sau khi biết họ có đánh giá cũ không.
  useEffect(() => {
    if (!invited || !account || !mine.isSuccess) return;
    setSignIn(null);
    setWriting(true);
    done();
  }, [invited, account?.id, mine.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps
  const own = mine.data;

  return (
    <section aria-label="Đánh giá" className="space-y-3 border-t border-border pt-3">
      <h3 className="font-heading text-xl font-semibold">Đánh giá tại quán</h3>
      {row.rating !== null && <Summary rating={row.rating} count={row.reviews} stars={profile.data?.stars} />}
      {profile.data && <Profile profile={profile.data} />}
      {sent && (
        <div className="rounded-lg bg-muted px-3 py-2 text-sm">
          <p role="status">{sent}</p>
          <a href="/cham" className="flex h-11 w-fit items-center font-semibold text-link underline">
            Chấm tiếp quán khác bạn đã đến
          </a>
        </div>
      )}
      {account ? (
        <button
          type="button"
          onClick={() => setWriting(true)}
          disabled={mine.isPending}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 border-dashed border-input px-3 text-left hover:bg-muted disabled:opacity-60"
        >
          <Avatar name={account.name} className="size-9 text-base" />
          <span className="flex-1">
            <span className="block text-base font-semibold">{own ? "Sửa đánh giá của bạn" : "Bạn thấy sao?"}</span>
            <span className="block text-sm text-muted-foreground">
              {own ? `${formatRating(own.rating)} sao, ${own.status === "approved" ? "đã đăng" : "đang chờ duyệt"}` : "Chấm sao, tick vài tiêu chí, gửi ảnh"}
            </span>
          </span>
          {own ? <Pencil aria-hidden className="size-5 shrink-0 text-muted-foreground" /> : <Camera aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
        </button>
      ) : (
        <div className="space-y-1">
          <Button variant="outline" className="h-12 w-full gap-2 text-base" onClick={() => setSignIn("login")}>
            <LogIn aria-hidden className="size-5" /> Đăng nhập để đánh giá
          </Button>
          <p className="text-sm text-muted-foreground">Mỗi tài khoản một đánh giá cho một quán, để số sao đáng tin.</p>
        </div>
      )}
      <Invite row={row} />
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
      {(reviews.data?.length ?? 0) > 1 && (
        <div role="group" aria-label="Xếp đánh giá" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" data-vaul-no-drag>
          {ORDERS.map((o) => (
            <button
              key={o.key}
              type="button"
              aria-pressed={order === o.key}
              onClick={() => setOrder(o.key)}
              className="h-11 shrink-0 rounded-full border border-input px-3.5 text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {failed}
        </p>
      )}
      <ul className="divide-y divide-border">
        {ordered(reviews.data ?? [], order).map((review) => (
          <ReviewItem
            key={review.id}
            onHelpful={review.mine ? undefined : () => void helpful(review)}
            review={review}
            catalog={catalog}
            criteria={criteria}
            onPhoto={setZoom}
            onPerson={onPerson}
            onReport={review.mine ? undefined : () => (account ? setReporting(review.id) : setSignIn("login"))}
          />
        ))}
      </ul>

      {reporting && account && (
        <ReportDialog
          kind="review"
          id={reporting}
          title="Báo cáo đánh giá này"
          note="Đánh giá này ẩn khỏi trang quán với bạn; người quản trị đọc rồi quyết có gỡ hẳn không."
          onClose={() => {
            setReporting(null);
            void client.invalidateQueries({ queryKey: ["reviews", row.id] });
          }}
        />
      )}
      {writing && account && (
        <ReviewForm
          row={row}
          catalog={catalog}
          criteria={criteria}
          old={own ?? null}
          locate={locate}
          onClose={() => setWriting(false)}
          onSent={(message) => {
            setWriting(false);
            setSent(message);
            for (const key of ["reviews", "reviews-mine", "profile"]) void client.invalidateQueries({ queryKey: [key, row.id] });
          }}
        />
      )}
      <Dialog open={invited && !account && !signIn} onOpenChange={(open) => !open && done()}>
        <DialogContent showCloseButton={false} className="gap-3 rounded-3xl sm:max-w-sm">
          <DialogTitle className="font-heading text-xl leading-snug font-bold">Bạn được nhờ đánh giá {row.name}</DialogTitle>
          <DialogDescription>Đã ghé quán rồi thì chấm vài tiêu chí, mất chừng nửa phút. Cần đăng nhập để mỗi người chỉ chấm một lần.</DialogDescription>
          <Button className="h-12 gap-2 text-base" onClick={() => setSignIn("login")}>
            <LogIn aria-hidden className="size-5" /> Đăng nhập hoặc tạo tài khoản
          </Button>
          <Button variant="ghost" className="h-11 text-base" onClick={done}>
            Để sau, xem quán đã
          </Button>
        </DialogContent>
      </Dialog>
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

export function useCriteria(kind: string) {
  return useQuery({ queryKey: ["criteria", kind], queryFn: () => getCriteria(kind), enabled: rated(kind), staleTime: Infinity }).data;
}

/** Điểm trung bình lớn bên trái, bên phải là số đánh giá ở từng mức sao. */
function Summary({ rating, count, stars }: { rating: number; count: number; stars?: number[] }) {
  const most = Math.max(1, ...(stars ?? []));
  return (
    <div className="flex items-center gap-4">
      <div className="shrink-0 text-center">
        <p className="font-heading text-5xl leading-[1.25] font-bold">{formatRating(rating)}</p>
        <Stars value={rating} />
        <p className="text-sm text-muted-foreground">{count} đánh giá</p>
      </div>
      {stars && stars.length === 5 && (
        <ul aria-label="Số đánh giá theo sao" className="min-w-0 flex-1 space-y-0.5">
          {[5, 4, 3, 2, 1].map((n) => (
            <li key={n} className="flex items-center gap-2 text-sm">
              <span className="w-3 text-right text-muted-foreground">{n}</span>
              <span aria-hidden className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-sign" style={{ width: `${(stars[n - 1] / most) * 100}%` }} />
              </span>
              <span className="sr-only">
                sao: {stars[n - 1]} đánh giá
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Gom đánh giá đã duyệt theo từng tiêu chí; chưa ai chấm thì không vẽ gì. */
function Profile({ profile }: { profile: PlaceProfile }) {
  if (!profile.criteria.length && !profile.paid.length) return null;
  return (
    <div className="space-y-2 rounded-2xl border border-border p-3">
      <h4 className="text-base font-semibold">Người đã đến chấm</h4>
      <ul className="space-y-2">
        {profile.criteria.map((c) => (
          <li key={c.code}>
            <p className="flex justify-between gap-2 text-sm">
              <span className="font-medium">{c.label}</span>
              <span className="shrink-0 text-muted-foreground">
                {c.good} khen, {c.bad} chê
              </span>
            </p>
            <span aria-hidden className="mt-1 block h-2 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-open" style={{ width: `${Math.round(c.share * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
      {profile.paid.length > 0 && (
        <p className="text-sm text-muted-foreground">Mức đã trả: {profile.paid.map((p) => `${p.label} (${p.count} người)`).join(", ")}</p>
      )}
    </div>
  );
}

/** Chép hoặc chia sẻ link mở thẳng form đánh giá, để nhờ người đã đến quán. */
function Invite({ row }: { row: Row }) {
  const [note, setNote] = useState<string | null>(null);
  const share = async () => {
    const url = inviteUrl(location.origin, row.id);
    try {
      if (navigator.share) return await navigator.share({ title: `Chấm giúp mình ${row.name} nhé`, url });
      await navigator.clipboard.writeText(url);
      setNote("Đã chép link. Gửi cho người đã đến quán nhé.");
    } catch (failed) {
      if ((failed as Error).name !== "AbortError") setNote(url);
    }
  };
  return (
    <div>
      <button type="button" onClick={() => void share()} className="flex h-11 items-center gap-2 text-sm font-semibold text-link">
        <Send aria-hidden className="size-4" /> Nhờ người đã đến đánh giá
      </button>
      {note && (
        <p role="status" className="text-sm break-all text-muted-foreground">
          {note}
        </p>
      )}
    </div>
  );
}

type ItemProps = {
  review: Review;
  catalog: TagCatalog | undefined;
  criteria: CriteriaSet | undefined;
  onPhoto: (name: string) => void;
  onPerson?: (id: string) => void;
  /** Bỏ trống với đánh giá của chính bạn. */
  onReport?: () => void;
  onHelpful?: () => void;
};

function ReviewItem({ review, catalog, criteria, onPhoto, onPerson, onReport, onHelpful }: ItemProps) {
  const ticks = review.criteria ?? {};
  const chosen = (good: boolean) => (criteria?.criteria ?? []).filter((c) => ticks[c.code] === good);
  const groups = Object.values(catalog ?? {}).flatMap((g) => g ?? []);
  const prices = new Set(groups.filter((g) => isPriceGroup(g.label)).flatMap((g) => g.tags.map((t) => t.key)));
  // Đặc điểm đã hiện ở dòng khen thì không lặp lại.
  const said = new Set(chosen(true).map((c) => c.tag));
  const paid = review.tags.find((t) => prices.has(t));
  const extra = review.tags.filter((t) => !prices.has(t) && !said.has(t));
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
    <li className="space-y-1.5 py-3 first:pt-0">
      <div className="flex items-center justify-between gap-1">
        {id && onPerson ? (
          <button type="button" onClick={() => onPerson(id)} className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-xl">
            {who}
          </button>
        ) : (
          <div className="flex min-h-12 min-w-0 items-center gap-2.5">{who}</div>
        )}
        {onReport && (
          <button type="button" onClick={onReport} aria-label={`Báo cáo đánh giá của ${name}`} className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
            <Flag aria-hidden className="size-4" />
          </button>
        )}
      </div>
      {review.team && <p className="w-fit rounded-full bg-muted px-2.5 py-0.5 text-sm font-medium">Đội khảo sát</p>}
      {review.verified && (
        <p className="flex items-center gap-1 text-sm font-medium text-open">
          <MapPinCheck aria-hidden className="size-4" /> Gửi tại quán
        </p>
      )}
      {review.text && <p className="text-sm break-words whitespace-pre-line">{review.text}</p>}
      {chosen(true).length > 0 && (
        <p className="flex gap-1.5 text-sm">
          <ThumbsUp aria-label="Khen" className="mt-0.5 size-4 shrink-0 text-open" />
          {chosen(true).map((c) => c.label).join(", ")}
        </p>
      )}
      {chosen(false).length > 0 && (
        <p className="flex gap-1.5 text-sm">
          <ThumbsDown aria-label="Chê" className="mt-0.5 size-4 shrink-0 text-destructive" />
          {chosen(false).map((c) => c.label).join(", ")}
        </p>
      )}
      {paid && <p className="text-sm text-muted-foreground">Đã trả: {tagLabel(catalog, paid)}</p>}
      {extra.length > 0 && <p className="text-sm text-muted-foreground">{extra.map((t) => tagLabel(catalog, t)).join(", ")}</p>}
      {review.photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {review.photos.map((name, i) => (
            <button key={name} type="button" className="shrink-0" onClick={() => onPhoto(name)} aria-label={`Xem ảnh ${i + 1}`}>
              <img src={photoUrl(name)} alt="" loading="lazy" className="size-24 rounded-xl object-cover" />
            </button>
          ))}
        </div>
      )}
      {onHelpful ? (
        <button
          type="button"
          aria-pressed={!!review.helped}
          onClick={onHelpful}
          className="flex h-11 items-center gap-1.5 rounded-full border border-input px-3.5 text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        >
          <ThumbsUp aria-hidden className={`size-4 ${review.helped ? "fill-current" : ""}`} /> Hữu ích{review.helpful ? ` (${review.helpful})` : ""}
        </button>
      ) : (
        !!review.helpful && <p className="text-sm text-muted-foreground">{review.helpful} người thấy hữu ích</p>
      )}
    </li>
  );
}

/** Số tiêu chí bày sẵn; phần còn lại bấm mới mở, để form không dài quá một màn. */
const FIRST = 4;

type FormProps = Pick<Props, "catalog" | "locate"> & {
  row: Pick<Row, "id" | "name" | "kind">;
  criteria: CriteriaSet | undefined;
  old: MyReview | null;
  onClose: () => void;
  onSent: (message: string) => void;
};

export function ReviewForm({ row, catalog, criteria, old, locate, onClose, onSent }: FormProps) {
  const account = useAccount();
  const all = catalog?.[row.kind] ?? [];
  const price = all.find((g) => isPriceGroup(g.label));
  const priceKeys = new Set(price?.tags.map((t) => t.key));
  const linked = new Set((criteria?.criteria ?? []).map((c) => c.tag));
  const [rating, setRating] = useState(old?.rating ?? 0);
  const [text, setText] = useState(old?.text ?? "");
  const [author, setAuthor] = useState(old?.author_name ?? account?.name ?? "");
  const [tags, setTags] = useState<string[]>(() => (old?.tags ?? []).filter((t) => !priceKeys.has(t) && !linked.has(t)));
  const [paid, setPaid] = useState(() => old?.tags.find((t) => priceKeys.has(t)) ?? "");
  const [ticks, setTicks] = useState<Record<string, boolean>>(old?.criteria ?? {});
  const [drop, setDrop] = useState<string[]>([]);
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [atPlace, setAtPlace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const asked = criteria?.criteria ?? [];
  // Bài cũ đã chấm tiêu chí nằm phía dưới thì mở hết, kẻo tưởng mất.
  const opened = more || asked.slice(FIRST).some((c) => old?.criteria && c.code in old.criteria);
  const groups = all.filter((g) => g !== price).map((g) => ({ ...g, tags: g.tags.filter((t) => !linked.has(t.key)) }));
  const kept = (old?.photos ?? []).filter((name) => !drop.includes(name));
  const room = MAX_PHOTOS - kept.length - photos.length;
  /** Chạm lại lựa chọn đang bật là về "không để ý". */
  const tick = (code: string, good: boolean) =>
    setTicks(({ [code]: now, ...rest }) => (now === good ? rest : { ...rest, [code]: good }));

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (files: FileList | null) => {
    const picked = Array.from(files ?? []);
    if (!picked.length) return;
    setError(picked.length > room ? `Mỗi đánh giá tối đa ${MAX_PHOTOS} ảnh.` : null);
    const next = await Promise.all(
      picked.slice(0, Math.max(0, room)).map(async (file) => {
        const blob = await shrink(file);
        return { blob, url: URL.createObjectURL(blob) };
      }),
    );
    setPhotos((list) => [...list, ...next].slice(0, MAX_PHOTOS - kept.length));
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
      const { verified, updated } = await sendReview(row.id, {
        rating,
        text,
        author,
        tags: paid ? [...tags, paid] : tags,
        criteria: ticks,
        drop,
        photos: photos.map((p) => p.blob),
        at,
      });
      record(row.id, "rated", true, Math.max(1, Math.round(rating))).catch(() => {});
      if (atPlace && at && !verified) note = " Bạn đang cách quán hơi xa nên không gắn nhãn tại quán.";
      onSent(updated ? `Đã lưu bản sửa. Đánh giá sẽ hiện lại sau khi được duyệt.${note}` : `Đã gửi, cảm ơn bạn! Đánh giá sẽ hiện sau khi được duyệt.${note}`);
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
            <DialogTitle className="font-heading text-2xl leading-tight font-bold">
              {old ? "Sửa đánh giá" : "Đánh giá"} {row.name}
            </DialogTitle>
            <DialogDescription>
              Chỉ cần số sao, còn lại tuỳ bạn. {old ? "Sửa xong sẽ chờ duyệt lại." : "Hiện lên sau khi được duyệt."}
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

          {criteria && (
            <fieldset className="space-y-1">
              <legend className="text-sm font-semibold">Chấm nhanh từng thứ</legend>
              <p className="text-sm text-muted-foreground">Không để ý thì bỏ trống. Chạm lại để bỏ chọn.</p>
              {(opened ? asked : asked.slice(0, FIRST)).map((c) => (
                <div key={c.code} role="group" aria-label={c.label} className="flex items-center gap-1.5 border-b border-border py-1.5 last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{c.label}</span>
                    <span className="block text-sm leading-snug text-muted-foreground">{c.hint}</span>
                  </span>
                  <button
                    type="button"
                    aria-pressed={ticks[c.code] === true}
                    onClick={() => tick(c.code, true)}
                    className="min-h-11 shrink-0 rounded-xl border border-input px-2.5 text-sm font-medium aria-pressed:border-transparent aria-pressed:bg-open aria-pressed:text-white"
                  >
                    Tốt
                  </button>
                  <button
                    type="button"
                    aria-pressed={ticks[c.code] === false}
                    onClick={() => tick(c.code, false)}
                    className="min-h-11 shrink-0 rounded-xl border border-input px-2.5 text-sm font-medium aria-pressed:border-transparent aria-pressed:bg-foreground aria-pressed:text-background"
                  >
                    Không tốt
                  </button>
                </div>
              ))}
              {!opened && asked.length > FIRST && (
                <button type="button" onClick={() => setMore(true)} className="flex h-11 items-center text-sm font-semibold text-link underline">
                  Chấm thêm {asked.length - FIRST} thứ nữa
                </button>
              )}
            </fieldset>
          )}

          {price && (
            <div className="space-y-1.5">
              <p className="text-sm font-semibold">Bạn trả khoảng bao nhiêu? ({price.label.replace("Ngân sách / ", "mỗi ")})</p>
              <ToggleGroup type="single" value={paid} onValueChange={setPaid} className="flex w-full flex-wrap justify-start gap-2" spacing={2}>
                {price.tags.map((t) => (
                  <ToggleGroupItem key={t.key} value={t.key} variant="outline" className="h-11 px-3 data-[state=on]:bg-sign data-[state=on]:text-sign-foreground">
                    {t.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-sm font-semibold">Ảnh tại quán (tối đa {MAX_PHOTOS})</p>
            <div className="flex flex-wrap gap-2">
              {kept.map((name, i) => (
                <div key={name} className="relative">
                  <span className="flex size-20 items-center justify-center rounded-xl bg-muted text-center text-sm">Ảnh cũ {i + 1}</span>
                  <button type="button" aria-label={`Bỏ ảnh cũ ${i + 1}`} onClick={() => setDrop((d) => [...d, name])} className="absolute top-0 right-0 flex size-11 items-start justify-end p-1">
                    <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-background">
                      <X aria-hidden className="size-4" />
                    </span>
                  </button>
                </div>
              ))}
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
              {room > 0 && (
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
              <ToggleGroup type="multiple" value={tags} onValueChange={(v) => setTags(v.slice(0, 8))} className="flex w-full flex-wrap justify-start gap-2" spacing={2}>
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

          {/* Nút gửi dính đáy hộp: chấm sao xong là gửi được, không phải cuộn hết form. */}
          <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 space-y-2 border-t border-border bg-popover px-4 py-3">
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={busy}>
              {busy ? "Đang gửi…" : old ? "Lưu bản sửa" : "Gửi đánh giá"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
