"use client";

import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ChevronRight, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAbout, useAccount } from "@/lib/account";
import type { Row } from "@/lib/explore";
import { forget, record, remember, useDevice, type Profile } from "@/lib/me";
import { whenLabel } from "@/lib/lists";
import { GuestTaste, Likes } from "./AccountDialog";
import { BackButton, ListShelf, SHELF_ROW } from "./Lists";
import { Note } from "./Note";
import type { Distances } from "./Origin";
import { PlaceRows } from "./Places";
import { WHAT_IS_KEPT } from "./Preference";

type Props = {
  profile: UseQueryResult<Profile>;
  /** Quán bạn thích hoặc có ghi chú. */
  rows: Row[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onExplore: () => void;
  /** Xem một danh sách đặt tên trên bản đồ. */
  onList: (id: string) => void;
  /** Đang mở mục "Đã thích". */
  liked: boolean;
  onLiked: (open: boolean) => void;
  distances: Distances;
};

/** Quán không thích chỉ nằm ở đây; bỏ đánh dấu thì lại được gợi ý. */
function Disliked({ places }: { places: Profile["hidden"] }) {
  const queries = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!places.length) return null;
  const undo = async (id: string) => {
    setError(null);
    setBusy(id);
    try {
      await record(id, "hide", false);
      await queries.invalidateQueries({ queryKey: ["me"] });
    } catch {
      setError("Chưa bỏ được. Bạn thử lại khi có mạng nha.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <details className="border-t border-border px-4">
      <summary className="flex min-h-12 cursor-pointer items-center text-base font-semibold">Quán bạn không thích ({places.length})</summary>
      <p className="text-sm text-pretty text-muted-foreground">Chỉ mình bạn thấy. Mình không gợi ý các quán này cho bạn.</p>
      <ul>
        {places.map((p) => (
          <li key={p.id} className="flex items-center gap-2 border-t border-border py-2 first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold break-words">{p.name}</span>
              <span className="block truncate text-sm text-muted-foreground">{p.address ?? "Chưa có địa chỉ"}</span>
            </span>
            <Button variant="outline" className="h-11 shrink-0 rounded-full px-3" disabled={busy === p.id} aria-label={`Bỏ không thích ${p.name}`} onClick={() => void undo(p.id)}>
              Bỏ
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

/** Chỗ kể sở thích ngay trong Gu; chưa kể gì thì mở sẵn. */
function Taste() {
  const account = useAccount();
  const about = useAbout();
  const told = account ? account.likes.length > 0 || !!account.note : !!about;
  const [open, setOpen] = useState<boolean | null>(null);
  const shown = open ?? !told;
  return (
    <section aria-label="Sở thích của bạn" className="space-y-2 border-t border-border px-4 pt-2 pb-3">
      <button type="button" aria-expanded={shown} onClick={() => setOpen(!shown)} className="flex min-h-11 w-full items-center justify-between gap-2 text-left">
        <span className="font-heading text-lg font-semibold">Sở thích của bạn</span>
        <span className="text-sm font-semibold text-link">{shown ? "Thu lại" : told ? "Sửa" : "Điền"}</span>
      </button>
      {shown && (account ? <Likes account={account} /> : <GuestTaste />)}
    </section>
  );
}

/** "Gu": các danh sách (chạm mới liệt kê quán), sở thích tự kể, và quán không thích để đổi ý. */
export function GuPanel({ profile, rows, selectedId, onSelect, onExplore, onList, liked, onLiked, distances }: Props) {
  const device = useDevice();
  const account = useAccount();
  const queries = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const erase = async () => {
    setError(null);
    try {
      await forget();
      queries.removeQueries({ queryKey: ["me"] });
      setConfirming(false);
    } catch {
      setError("Chưa xoá được. Bạn thử lại khi có mạng nhé.");
    }
  };
  const title = <h1 className="font-heading text-2xl leading-tight font-bold">Gu</h1>;

  if (!device)
    return (
      <div className="space-y-3 pb-1">
        <div className="space-y-3 px-4">
          {title}
          <p className="text-sm text-pretty">Cho mình ghi nhớ thì bạn bấm thích, không thích và ghi chú được. Quán bạn thích chính là gu của bạn.</p>
          <p className="text-sm text-pretty text-muted-foreground">{WHAT_IS_KEPT}</p>
          <Button className="h-12 w-full text-base" onClick={() => remember()}>
            Cho mình ghi nhớ gu
          </Button>
        </div>
        <Taste />
      </div>
    );

  const notes = profile.data?.notes ?? {};
  const marks = (id: string) => {
    if (!profile.data?.saved.some((p) => p.id === id)) return "Có ghi chú";
    const at = profile.data.saved_at?.[id];
    return at ? `Thích lúc ${whenLabel(at)}` : "Bạn thích";
  };
  const disliked = profile.data?.hidden ?? [];
  const body = (
    <>
      {profile.isError ? (
        <div role="alert" className="space-y-2 px-4 pb-3 text-sm">
          <p>Chưa tải được quán của bạn.</p>
          <Button className="h-11" onClick={() => void profile.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : !profile.data ? (
        <p className="px-4 pb-3 text-sm text-muted-foreground">Đang xem lại quán của bạn…</p>
      ) : !rows.length ? (
        <div className="space-y-2 px-4 pb-3">
          <p className="text-sm text-pretty">Chưa có quán nào. Mở một quán rồi bấm nút thích (ngón tay cái) ở đáy, sau đó ghi chú được.</p>
          <Button className="h-12 w-full text-base" onClick={onExplore}>
            Đi tìm quán
          </Button>
        </div>
      ) : (
        <PlaceRows
          rows={rows}
          state="ready"
          selectedId={selectedId}
          numbered={false}
          onSelect={onSelect}
          distances={distances}
          onReset={onExplore}
          onRetry={() => void profile.refetch()}
          below={(row) => (
            <div className="px-4 pb-2">
              <p className="pb-1 text-sm font-semibold">{marks(row.id)}</p>
              <Note id={row.id} text={notes[row.id] ?? ""} />
            </div>
          )}
        />
      )}
    </>
  );
  if (liked)
    return (
      <div className="pb-3">
        <div className="px-4 pb-2">
          <BackButton onClick={() => onLiked(false)} />
          <h1 className="font-heading text-2xl leading-[1.35] font-bold">Đã thích</h1>
          <p className="text-sm text-muted-foreground">Chỉ mình bạn thấy. Quán có ghi chú cũng nằm ở đây.</p>
        </div>
        {body}
      </div>
    );
  const likedRow = (
    <button type="button" onClick={() => onLiked(true)} className={SHELF_ROW}>
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-food text-white">
        <ThumbsUp className="size-5 fill-current" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="font-heading block text-base font-semibold">Đã thích</span>
        <span className="block text-sm text-muted-foreground">{profile.data ? `${rows.length} quán` : profile.isError ? "Chưa tải được" : "Đang tải…"}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0" />
    </button>
  );
  return (
    <div className="pb-3">
      <div className="px-4 pb-2">{title}</div>
      <ListShelf onOpen={onList} first={likedRow} />
      <Taste />
      <Disliked places={disliked} />
      {(rows.length > 0 || disliked.length > 0 || !account) && (
        <div className="space-y-2 border-t border-border px-4 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {confirming ? (
            <div className="space-y-2">
              <p className="text-sm">{account ? "Xoá hết quán thích, không thích và ghi chú trong tài khoản?" : "Xoá hết quán thích, không thích và ghi chú, rồi ngừng ghi nhớ?"}</p>
              <div className="flex gap-2">
                <Button variant="destructive" className="h-11 flex-1" onClick={erase}>
                  Xoá hết
                </Button>
                <Button variant="outline" className="h-11 flex-1" onClick={() => setConfirming(false)}>
                  Giữ lại
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" className="h-11 px-0 underline" onClick={() => setConfirming(true)}>
              {account ? "Xoá hết quán của bạn" : "Xoá và ngừng ghi nhớ gu"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
