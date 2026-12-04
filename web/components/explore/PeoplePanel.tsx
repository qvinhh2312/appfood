"use client";

import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ArrowLeft, Ban, Flag } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { setPublic, useAccount } from "@/lib/account";
import type { Place } from "@/lib/api";
import { icon3d, iconKey } from "@/lib/icons";
import { discover, DID, feed, follow, personProfile, type Activity, type PersonProfile } from "@/lib/people";
import { block, blockedPeople } from "@/lib/reports";
import { photoUrl } from "@/lib/reviews";
import { Avatar } from "./Avatar";
import { ReportDialog } from "./ReportDialog";
import { formatRating, Stars } from "./Stars";

type Props = {
  /** Hồ sơ đang mở; null là bảng tin. */
  viewing: string | null;
  profile: UseQueryResult<PersonProfile>;
  onView: (id: string | null) => void;
  onPlace: (id: string) => void;
  onSignIn: () => void;
};

const when = (at: string) => new Date(at).toLocaleDateString("vi-VN");
const TITLE = "font-heading text-lg font-semibold";

/** Ai được xem gì khi bật công khai. Mặc định tắt. */
const SHOWN_TO_OTHERS = "Bật thì ai cũng xem được tên, quán muốn đi, đã đi, đánh giá đã duyệt của bạn và theo dõi bạn. Ghi chú, quán không hợp và lịch sử hỏi trợ lý không bao giờ hiện.";

function useActions() {
  const queries = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await job();
      await Promise.all(["people", "reviews"].map((key) => queries.invalidateQueries({ queryKey: [key] })));
    } catch (failed) {
      setError((failed as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error };
}

const PLAIN = "flex h-11 items-center gap-2 rounded-full px-1 text-sm font-semibold text-muted-foreground";

/** Báo cáo hoặc chặn một người. Chặn thì hỏi lại và nói rõ chuyện gì xảy ra. */
function Safety({ person, onBlocked, onSignIn }: { person: PersonProfile; onBlocked: () => void; onSignIn: () => void }) {
  const account = useAccount();
  const { run, busy, error } = useActions();
  const [open, setOpen] = useState<"report" | "block" | null>(null);
  const ask = (what: "report" | "block") => (account ? setOpen(what) : onSignIn());
  return (
    <div className="flex gap-4 border-t border-border pt-2">
      <button type="button" className={PLAIN} onClick={() => ask("report")}>
        <Flag aria-hidden className="size-4" /> Báo cáo
      </button>
      <button type="button" className={PLAIN} onClick={() => ask("block")}>
        <Ban aria-hidden className="size-4" /> Chặn
      </button>
      {open === "report" && <ReportDialog kind="person" id={person.id} title={`Báo cáo ${person.name}`} note="Người quản trị đọc rồi mới quyết. Người bị báo cáo không biết ai gửi." onClose={() => setOpen(null)} />}
      <Dialog open={open === "block"} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent showCloseButton={false} className="gap-3 rounded-3xl sm:max-w-sm">
          <DialogTitle className="font-heading text-xl leading-snug font-bold break-words">Chặn {person.name}?</DialogTitle>
          <DialogDescription>Hai bạn không còn thấy trang và hoạt động của nhau, và bỏ theo dõi cả hai chiều. Đánh giá của người này không hiện với bạn nữa. Không có thông báo nào gửi cho họ.</DialogDescription>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            className="h-12 text-base"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await block(person.id, true);
                setOpen(null);
                onBlocked();
              })
            }
          >
            Chặn
          </Button>
          <Button variant="ghost" className="h-11 text-base" onClick={() => setOpen(null)}>
            Thôi
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Chỉ hiện khi bạn đã chặn ai đó. */
function Blocked() {
  const account = useAccount();
  const { run, busy, error } = useActions();
  const list = useQuery({ queryKey: ["people", "blocked", account?.id], queryFn: blockedPeople, enabled: !!account });
  if (!list.data?.length) return null;
  return (
    <details className="rounded-2xl border border-border px-3">
      <summary className="flex min-h-12 cursor-pointer items-center text-base font-semibold">Người bạn đã chặn · {list.data.length}</summary>
      <ul>
        {list.data.map((person) => (
          <li key={person.id} className="flex items-center gap-2.5 border-t border-border py-2">
            <Avatar name={person.name} className="size-9 text-base" />
            <span className="min-w-0 flex-1 truncate text-base">{person.name}</span>
            <Button variant="outline" className="h-11 shrink-0 rounded-full px-4" aria-label={`Bỏ chặn ${person.name}`} disabled={busy} onClick={() => void run(() => block(person.id, false))}>
              Bỏ chặn
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="pb-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </details>
  );
}

function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-2 text-sm">
      <p>{what}</p>
      <Button className="h-11 rounded-full" onClick={onRetry}>
        Thử lại
      </Button>
    </div>
  );
}

function FollowButton({ on, name, busy, onClick }: { on: boolean; name: string; busy: boolean; onClick: () => void }) {
  return (
    <Button variant={on ? "outline" : "default"} aria-pressed={on} aria-label={on ? `Bỏ theo dõi ${name}` : `Theo dõi ${name}`} className="h-11 shrink-0 rounded-full px-4 text-base" disabled={busy} onClick={onClick}>
      {on ? "Đang theo dõi" : "Theo dõi"}
    </Button>
  );
}

/** Một việc của một người: chạm tên mở trang, chạm quán mở quán. */
function Entry({ item, onView, onPlace }: { item: Activity; onView?: (id: string) => void; onPlace: (id: string) => void }) {
  return (
    <li className="space-y-1.5 border-t border-border py-3 first:border-t-0">
      {onView && (
        <button type="button" onClick={() => onView(item.person.id)} className="flex min-h-11 items-center gap-2.5 rounded-xl text-base">
          <Avatar name={item.person.name} className="size-9 text-base" />
          <span className="text-left">
            <span className="font-semibold">{item.person.name}</span> {DID[item.did]}
          </span>
        </button>
      )}
      <button type="button" onClick={() => onPlace(item.place_id)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-muted px-3 py-2 text-left">
        <img src={icon3d(iconKey(item.category, item.place_name))} alt="" width={40} height={40} loading="lazy" className="size-10 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="font-heading block truncate text-lg font-semibold">{item.place_name}</span>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            {item.rating !== null ? <Stars value={item.rating} /> : !onView && DID[item.did]} {when(item.at)}
          </span>
        </span>
      </button>
      {item.text && <p className="text-base break-words whitespace-pre-line">{item.text}</p>}
      {item.photos.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto" data-vaul-no-drag>
          {item.photos.map((name, i) => (
            <img key={name} src={photoUrl(name)} alt={`Ảnh ${i + 1} tại ${item.place_name}`} loading="lazy" className="size-24 shrink-0 rounded-xl object-cover" />
          ))}
        </div>
      )}
    </li>
  );
}

function Shelf({ title, places, total, empty, onPlace }: { title: string; places: Place[]; total?: number; empty: string; onPlace: (id: string) => void }) {
  return (
    <section>
      <h3 className={TITLE}>
        {title}
        {total !== undefined && <span className="text-muted-foreground"> · {total}</span>}
      </h3>
      {places.length ? (
        <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1" data-vaul-no-drag>
          {places.map((p) => (
            <li key={p.id} className="shrink-0">
              <button type="button" onClick={() => onPlace(p.id)} className="flex h-32 w-28 flex-col items-center justify-center gap-1 rounded-2xl border border-border bg-card px-2 text-center">
                <img src={icon3d(iconKey(p.category, p.name))} alt="" width={48} height={48} loading="lazy" className="size-12" />
                <span className="line-clamp-2 text-sm leading-snug font-semibold">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

/** Phân bố số sao đã chấm, nửa sao một cột. */
function Histogram({ counts }: { counts: number[] }) {
  const most = Math.max(...counts);
  if (!most) return <p className="text-sm text-muted-foreground">Chưa chấm quán nào.</p>;
  return (
    <div>
      <div role="img" aria-label={`Số đánh giá theo sao: ${counts.map((n, i) => n && `${formatRating((i + 1) / 2)} sao ${n}`).filter(Boolean).join(", ")}`} className="flex h-16 items-end gap-1">
        {counts.map((n, i) => (
          <span key={i} title={`${formatRating((i + 1) / 2)} sao: ${n}`} className={`flex-1 rounded-t ${n ? "bg-pink" : "bg-border"}`} style={{ height: n ? `${Math.max(8, (n / most) * 100)}%` : 2 }} />
        ))}
      </div>
      <p className="flex justify-between text-sm text-muted-foreground">
        <span>0,5 sao</span>
        <span>5 sao</span>
      </p>
    </div>
  );
}

function ProfileView({ profile, onView, onPlace, onSignIn }: Omit<Props, "viewing">) {
  const account = useAccount();
  const { run, busy, error } = useActions();
  const back = (
    <Button variant="ghost" className="-ml-2 h-11 gap-1.5 rounded-full px-3 text-base" onClick={() => onView(null)}>
      <ArrowLeft aria-hidden className="size-5" /> Bạn bè
    </Button>
  );
  if (profile.isPending || profile.isError)
    return (
      <div className="space-y-2 px-4 pb-4">
        {back}
        {profile.isError ? <Failed what="Chưa mở được hồ sơ này. Có thể người đó đã tắt công khai." onRetry={() => void profile.refetch()} /> : <p className="text-sm text-muted-foreground">Đang mở hồ sơ…</p>}
      </div>
    );
  const p = profile.data;
  return (
    <div className="space-y-4 px-4 pb-5">
      {back}
      <header className="!mt-1 flex items-center gap-3">
        <Avatar name={p.name} className="size-16 text-3xl" />
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl leading-[1.35] font-bold break-words">{p.name}</h1>
          <p className="text-sm text-muted-foreground">
            {p.followers} người theo dõi · đang theo {p.follows}
          </p>
        </div>
      </header>
      {!p.me && <FollowButton on={p.following} name={p.name} busy={busy} onClick={() => (account ? void run(() => follow(p.id, !p.following)) : onSignIn())} />}
      {p.me && !p.public && <p className="rounded-2xl bg-muted p-3 text-sm">Hồ sơ đang kín: chỉ bạn thấy trang này.</p>}
      {account && !p.me && (
        <p className="rounded-2xl bg-muted p-3 text-sm text-pretty">
          {p.taste ? (
            <>
              <span className="font-heading block text-lg font-semibold">Hợp gu {p.taste.percent}%</span>
              Tính từ số sao và tiêu chí đã tick ở {p.taste.shared} quán cả hai cùng đánh giá.
            </>
          ) : (
            "Chưa tính được mức hợp gu: cần ít nhất 3 quán cả hai cùng đánh giá."
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Đã đi", p.been_count],
          ["Muốn đi", p.want_count],
          ["Đánh giá", p.review_count],
        ].map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse rounded-2xl bg-muted py-2">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-heading text-2xl leading-[1.35] font-bold">{n}</dd>
          </div>
        ))}
      </dl>
      <Shelf title="Ruột nhất" places={p.favourites} empty="Chưa có quán nào được chấm từ 4 sao." onPlace={onPlace} />
      <section className="space-y-1">
        <h3 className={TITLE}>Cách chấm sao</h3>
        <Histogram counts={p.histogram} />
      </section>
      <section>
        <h3 className={TITLE}>Đánh giá gần đây</h3>
        {p.reviews.length ? (
          <ul>
            {p.reviews.map((item) => (
              <Entry key={`${item.place_id}-${item.at}`} item={item} onPlace={onPlace} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Chưa có đánh giá nào được duyệt.</p>
        )}
      </section>
      <Shelf title="Muốn đi" places={p.want} total={p.want_count} empty="Chưa có quán nào." onPlace={onPlace} />
      <Shelf title="Đã đi" places={p.been} total={p.been_count} empty="Chưa có quán nào." onPlace={onPlace} />
      {!p.me && <Safety person={p} onBlocked={() => onView(null)} onSignIn={onSignIn} />}
    </div>
  );
}

/** "Bạn bè": việc mới của người bạn theo dõi, tìm người cùng gu, và công tắc công khai của bạn. */
export function PeoplePanel(props: Props) {
  const { viewing, onView, onPlace, onSignIn } = props;
  const account = useAccount();
  const { run, busy, error } = useActions();
  const news = useQuery({ queryKey: ["people", "feed", account?.id], queryFn: feed, enabled: !!account && !viewing });
  const others = useQuery({ queryKey: ["people", "discover", account?.id], queryFn: discover, enabled: !viewing });
  if (viewing) return <ProfileView {...props} />;
  return (
    <div className="space-y-4 px-4 pb-5">
      <h1 className="font-heading text-2xl leading-[1.35] font-bold">Bạn bè</h1>
      {account ? (
        <section aria-label="Hồ sơ của bạn" className="space-y-2 rounded-2xl bg-muted p-3">
          <label className="flex min-h-11 items-center justify-between gap-3">
            <span className="text-base font-semibold">Công khai hồ sơ</span>
            <input type="checkbox" role="switch" checked={account.public} disabled={busy} onChange={(e) => void run(() => setPublic(e.target.checked))} className="switch" />
          </label>
          <p className="text-sm text-pretty text-muted-foreground">{SHOWN_TO_OTHERS}</p>
          <Button variant="outline" className="h-11 w-full gap-2 rounded-full text-base" onClick={() => onView(account.id)}>
            <Avatar name={account.name} className="size-7 text-sm" /> Xem trang của bạn
          </Button>
        </section>
      ) : (
        <div className="space-y-2 rounded-2xl bg-muted p-3">
          <p className="text-base text-pretty">Đăng nhập để theo dõi người cùng gu và xem họ vừa đi đâu.</p>
          <Button className="h-12 w-full rounded-full text-base" onClick={onSignIn}>
            Đăng nhập
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {account && (
        <section>
          <h2 className={TITLE}>Mới từ người bạn theo dõi</h2>
          {news.isPending ? (
            <p className="text-sm text-muted-foreground">Đang xem có gì mới…</p>
          ) : news.isError ? (
            <Failed what="Chưa tải được bảng tin." onRetry={() => void news.refetch()} />
          ) : news.data.length ? (
            <ul>
              {news.data.map((item) => (
                <Entry key={`${item.person.id}-${item.did}-${item.place_id}`} item={item} onView={onView} onPlace={onPlace} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-pretty text-muted-foreground">Chưa có gì. Theo dõi vài người ở dưới thì quán họ đi sẽ hiện ở đây và trên bản đồ.</p>
          )}
        </section>
      )}
      <section>
        <h2 className={TITLE}>Người để hồ sơ công khai</h2>
        {others.isPending ? (
          <p className="text-sm text-muted-foreground">Đang tìm…</p>
        ) : others.isError ? (
          <Failed what="Chưa tải được danh sách." onRetry={() => void others.refetch()} />
        ) : others.data.length ? (
          <ul>
            {others.data.map((person) => (
              <li key={person.id} className="flex items-center gap-2 border-t border-border py-2 first:border-t-0">
                <button type="button" onClick={() => onView(person.id)} className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left">
                  <Avatar name={person.name} />
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold">{person.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {person.taste
                        ? `Hợp gu ${person.taste.percent}% · ${person.taste.shared} quán cùng chấm`
                        : person.shared
                          ? `${person.shared} quán trùng với bạn`
                          : `${person.reviews} đánh giá · đã đi ${person.been}`}
                    </span>
                  </span>
                </button>
                <FollowButton on={person.following} name={person.name} busy={busy} onClick={() => (account ? void run(() => follow(person.id, !person.following)) : onSignIn())} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-pretty text-muted-foreground">Chưa ai bật công khai hồ sơ. Bật của bạn để làm người đầu tiên.</p>
        )}
      </section>
      <Blocked />
    </div>
  );
}

export const useProfileOf = (id: string | null) => useQuery({ queryKey: ["people", "profile", id], queryFn: () => personProfile(id!), enabled: !!id });
