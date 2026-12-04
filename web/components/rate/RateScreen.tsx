"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, LocateFixed, LogIn, Search, Send, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AccountDialog, type Section } from "@/components/explore/AccountDialog";
import { ReviewForm, useCriteria } from "@/components/explore/Reviews";
import { formatRating } from "@/components/explore/Stars";
import { useLocation } from "@/components/explore/useLocation";
import { useTheme } from "@/components/explore/useTheme";
import { Button } from "@/components/ui/button";
import { myReviews, useAccount } from "@/lib/account";
import { placesByName, searchPlaces, type Place } from "@/lib/api";
import { fullAddress, type Kind } from "@/lib/explore";
import { getMyReview, type MyReview } from "@/lib/reviews";
import { useDebounced } from "@/lib/useDebounced";
import { useTags } from "@/lib/useTags";

const KIND: Partial<Record<Kind, string>> = { restaurant: "Quán ăn", cafe: "Cafe", photobooth: "Photobooth" };
const STATUS = { pending: "đang chờ duyệt", approved: "đã đăng", rejected: "không được duyệt" };
/** Bán kính khi hỏi "quán quanh chỗ tôi": đủ cho GPS lệch trong ngõ. */
const NEAR_M = 300;

type Picked = { place: Pick<Place, "id" | "name" | "category">; old: MyReview | null };

/** Chấm liền nhiều quán đã đến: gõ tên, chấm sao, gửi, sang quán kế. Đây là link gửi cho bạn bè. */
export function RateScreen() {
  useTheme();
  const account = useAccount();
  const tags = useTags();
  const client = useQueryClient();
  const { request } = useLocation();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim(), 300);
  const [near, setNear] = useState<Place[] | null>(null);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [signIn, setSignIn] = useState<Section | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [shared, setShared] = useState<string | null>(null);

  const found = useQuery({ queryKey: ["by-name", q], queryFn: ({ signal }) => placesByName(q, signal), enabled: q.length >= 2 });
  const mine = useQuery({ queryKey: ["my-reviews", account?.email], queryFn: myReviews, enabled: !!account });
  const done = new Map((mine.data ?? []).map((r) => [r.place_id, r]));
  const typing = text.trim().length >= 2;
  const list = typing ? found.data : near;

  const open = async (place: Picked["place"]) => {
    if (!account) return setSignIn("register");
    setProblem(null);
    setSent(null);
    try {
      setPicked({ place, old: await getMyReview(place.id) });
    } catch (failed) {
      setProblem(failed instanceof TypeError ? "Không kết nối được máy chủ." : (failed as Error).message);
    }
  };

  const around = async () => {
    setLocating(true);
    setProblem(null);
    try {
      const at = await request();
      const result = await searchPlaces({ ...at, radius: NEAR_M }, { categories: ["restaurant", "cafe", "photobooth"], limit: 30 });
      setText("");
      setNear(result.places);
    } catch (failed) {
      setProblem(failed instanceof TypeError ? "Không kết nối được máy chủ." : (failed as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const share = async () => {
    const url = `${location.origin}/cham`;
    try {
      if (navigator.share) return await navigator.share({ title: "Chấm giúp mình mấy quán bạn đã đến nhé", url });
      await navigator.clipboard.writeText(url);
      setShared("Đã chép link trang này.");
    } catch (failed) {
      if ((failed as Error).name !== "AbortError") setShared(url);
    }
  };

  return (
    <main className="mx-auto min-h-dvh max-w-lg space-y-4 px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <Link href="/" className="flex h-11 w-fit items-center gap-2 text-sm font-semibold text-link">
        <ArrowLeft aria-hidden className="size-4" /> Về bản đồ
      </Link>
      <header className="space-y-1">
        <h1 className="font-heading text-2xl leading-tight font-bold">Quán bạn đã đến</h1>
        <p className="text-pretty">Gõ tên, chấm sao, gửi. Chỉ cần số sao, mỗi quán chừng nửa phút.</p>
      </header>

      {!account && (
        <div className="enamel space-y-2 bg-card p-3">
          <p className="text-sm text-pretty">Cần tài khoản để mỗi người chỉ chấm một quán một lần, nhờ vậy số sao mới đáng tin.</p>
          <div className="flex gap-2">
            <Button className="h-12 flex-1 gap-2 text-base" onClick={() => setSignIn("register")}>
              <LogIn aria-hidden className="size-5" /> Tạo tài khoản
            </Button>
            <Button variant="outline" className="h-12 text-base" onClick={() => setSignIn("login")}>
              Đăng nhập
            </Button>
          </div>
        </div>
      )}

      {account && mine.data && (
        <p role="status" className="text-base font-semibold">
          {done.size ? `Bạn đã chấm ${done.size} quán. Còn quán nào nữa không?` : "Bạn chưa chấm quán nào. Bắt đầu từ quán gần đây nhất nhé."}
        </p>
      )}
      {sent && (
        <p role="status" className="rounded-xl bg-muted px-3 py-2 text-sm">
          {sent}
        </p>
      )}

      <div className="space-y-2">
        <label className="flex h-12 items-center gap-2 rounded-full border border-input bg-card px-4 focus-within:outline-2 focus-within:outline-ring">
          <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Tên quán bạn đã đến"
            placeholder="Tên quán, ví dụ: Phở Thìn"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-base outline-none"
          />
          {text && (
            <button type="button" aria-label="Xoá chữ đã gõ" onClick={() => setText("")} className="-mr-3 flex size-11 shrink-0 items-center justify-center">
              <X aria-hidden className="size-5" />
            </button>
          )}
        </label>
        <Button variant="outline" className="h-11 gap-2 rounded-full" disabled={locating} onClick={() => void around()}>
          <LocateFixed aria-hidden className="size-4" /> {locating ? "Đang lấy vị trí…" : "Đang ngồi ở quán? Tìm quanh tôi"}
        </Button>
      </div>

      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}

      <section aria-label="Quán tìm được" aria-busy={typing && found.isFetching}>
        {typing && found.isPending && <p className="text-sm text-muted-foreground">Đang tìm…</p>}
        {typing && found.isError && (
          <p role="alert" className="text-sm">
            Chưa tìm được.{" "}
            <button type="button" className="h-11 font-semibold text-link underline" onClick={() => void found.refetch()}>
              Thử lại
            </button>
          </p>
        )}
        {list && !list.length && <p className="text-sm text-pretty text-muted-foreground">{typing ? "Không thấy quán nào tên vậy. Thử gõ ít chữ hơn nhé." : "Không thấy quán nào quanh bạn. Gõ tên quán thử nhé."}</p>}
        {!!list?.length && (
          <ul className="divide-y divide-border">
            {list.map((place) => {
              const old = done.get(place.id);
              return (
                <li key={place.id}>
                  <button type="button" onClick={() => void open(place)} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="font-heading block text-lg leading-snug font-semibold">{place.name}</span>
                      <span className="block text-sm text-muted-foreground">
                        {KIND[place.category as Kind]}, {fullAddress(place.address, place.ward)}
                      </span>
                    </span>
                    {old ? (
                      <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-open">
                        <Check aria-hidden className="size-4" /> {formatRating(old.rating)} sao
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">Chấm</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {!typing && !near && !!mine.data?.length && (
        <section aria-label="Quán bạn đã chấm" className="space-y-1">
          <h2 className="font-heading text-xl font-semibold">Đã chấm</h2>
          <ul className="divide-y divide-border">
            {mine.data.map((r) => (
              <li key={r.id}>
                <Link href={`/?quan=${r.place_id}`} className="flex min-h-14 flex-col justify-center py-2">
                  <span className="text-base font-semibold">{r.place_name}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatRating(r.rating)} sao, {STATUS[r.status]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div>
        <button type="button" onClick={() => void share()} className="flex h-11 items-center gap-2 text-sm font-semibold text-link">
          <Send aria-hidden className="size-4" /> Gửi trang này cho bạn bè
        </button>
        {shared && (
          <p role="status" className="text-sm break-all text-muted-foreground">
            {shared}
          </p>
        )}
      </div>

      {picked && account && (
        <PlaceForm
          picked={picked}
          catalog={tags.data}
          locate={request}
          onClose={() => setPicked(null)}
          onSent={(message) => {
            const id = picked.place.id;
            setPicked(null);
            setSent(`${picked.place.name}: ${message}`);
            setText("");
            for (const key of [["my-reviews"], ["reviews", id], ["reviews-mine", id], ["profile", id]]) void client.invalidateQueries({ queryKey: key });
          }}
        />
      )}
      {signIn && <AccountDialog section={account ? null : signIn} onSection={setSignIn} onPlace={() => {}} />}
    </main>
  );
}

function PlaceForm({ picked, ...rest }: { picked: Picked } & Pick<React.ComponentProps<typeof ReviewForm>, "catalog" | "locate" | "onClose" | "onSent">) {
  const criteria = useCriteria(picked.place.category);
  return <ReviewForm row={{ id: picked.place.id, name: picked.place.name, kind: picked.place.category as Kind }} criteria={criteria} old={picked.old} {...rest} />;
}
