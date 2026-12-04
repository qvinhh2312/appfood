"use client";

import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Flag, Link2, Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ApiError, useAccount } from "@/lib/account";
import type { Row } from "@/lib/explore";
import { changeList, createList, deleteList, myLists, setInList, shareUrl, type ListView, type PlaceList } from "@/lib/lists";
import { AccountDialog, type Section } from "./AccountDialog";
import { NameForm } from "./ListPicker";
import { PlaceRows } from "./Places";
import { ReportDialog } from "./ReportDialog";
import { ScrollRow } from "./ScrollRow";

const CHIP = "flex min-h-14 max-w-48 shrink-0 snap-start flex-col justify-center rounded-2xl border border-border bg-card px-3 py-1.5 text-left hover:bg-muted";

/** Hàng danh sách ở đầu "Gu của bạn". Chạm một danh sách là xem nó trên bản đồ. */
export function ListShelf({ onOpen }: { onOpen: (id: string) => void }) {
  const account = useAccount();
  const queries = useQueryClient();
  const lists = useQuery({ queryKey: ["lists", account?.id], queryFn: () => myLists(), enabled: !!account });
  const [making, setMaking] = useState(false);
  const [signIn, setSignIn] = useState<Section | null>(null);

  if (!account)
    return (
      <div className="px-4 pb-2">
        <p className="text-sm text-pretty text-muted-foreground">
          Đăng nhập để đặt tên danh sách và gửi link cho bạn bè.{" "}
          <button type="button" className="h-11 font-medium text-link underline" onClick={() => setSignIn("login")}>
            Đăng nhập
          </button>
        </p>
        {signIn && <AccountDialog section={signIn} onSection={setSignIn} onPlace={() => {}} />}
      </div>
    );
  return (
    <section aria-label="Danh sách của bạn" className="space-y-1 pb-3">
      <h2 className="font-heading px-4 text-lg font-semibold">Danh sách của bạn</h2>
      {lists.isPending && <p className="px-4 text-sm text-muted-foreground">Đang tải danh sách…</p>}
      {lists.isError && (
        <p role="alert" className="px-4 text-sm">
          Chưa tải được danh sách.{" "}
          <button type="button" className="h-11 font-medium text-link underline" onClick={() => void lists.refetch()}>
            Thử lại
          </button>
        </p>
      )}
      {lists.data && (
        <ScrollRow label="Danh sách của bạn" className="px-4 py-1">
          {lists.data.map((list) => (
            <button key={list.id} type="button" onClick={() => onOpen(list.id)} className={CHIP}>
              <span className="font-heading max-w-full truncate text-base font-semibold">{list.name}</span>
              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                {list.count} quán
                {list.share && (
                  <>
                    <Link2 aria-hidden className="size-4" />
                    <span>có link</span>
                  </>
                )}
              </span>
            </button>
          ))}
          <button type="button" aria-haspopup="dialog" onClick={() => setMaking(true)} className={`${CHIP} !flex-row items-center gap-1.5 text-base font-semibold`}>
            <Plus aria-hidden className="size-5" /> Danh sách mới
          </button>
        </ScrollRow>
      )}
      {making && (
        <Dialog open onOpenChange={(open) => !open && setMaking(false)}>
          <DialogContent showCloseButton={false} className="gap-3 rounded-3xl sm:max-w-sm">
            <DialogTitle className="font-heading text-xl leading-snug font-bold">Danh sách mới</DialogTitle>
            <DialogDescription>Để riêng tư, chỉ bạn thấy, tới khi bạn tạo link chia sẻ.</DialogDescription>
            <NameForm
              label="Tên danh sách"
              action="Tạo danh sách"
              onSend={async (name) => {
                const made = await createList(name);
                await queries.invalidateQueries({ queryKey: ["lists"] });
                setMaking(false);
                onOpen(made.id);
              }}
            />
            <Button variant="ghost" className="h-11 text-base" onClick={() => setMaking(false)}>
              Thôi
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** Chia sẻ, đổi tên, xoá danh sách của mình. */
function Manage({ list, onDeleted }: { list: PlaceList; onDeleted: () => void }) {
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [open, setOpen] = useState<"rename" | "delete" | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: ["lists"] });
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      await work();
      await refresh();
    } catch (failed) {
      setError((failed as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const url = shareUrl(location.origin, list.share!);
    try {
      if (navigator.share) return await navigator.share({ title: list.name, url });
      await navigator.clipboard.writeText(url);
      setSent("Đã chép link.");
    } catch (failed) {
      if ((failed as Error).name !== "AbortError") setSent(url);
    }
  };
  return (
    <div className="space-y-2">
      <div className="space-y-2 rounded-2xl bg-muted p-3">
        <p className="text-sm text-pretty">
          {list.share
            ? "Đang chia sẻ: ai có link đều xem được tên bạn và các quán trong đây. Tắt thì link đã gửi không mở được nữa."
            : "Đang riêng tư. Tạo link thì ai có link đều xem được tên bạn, tên danh sách và các quán trong đó, không cần đăng nhập. Ghi chú không đi kèm."}
        </p>
        <div className="flex flex-wrap gap-2">
          {list.share ? (
            <>
              <Button className="h-11 rounded-full px-4" onClick={() => void send()}>
                <Link2 aria-hidden className="size-4" /> Gửi link
              </Button>
              <Button variant="outline" className="h-11 rounded-full px-4" disabled={busy} onClick={() => void run(() => changeList(list.id, { shared: false }))}>
                Tắt link
              </Button>
            </>
          ) : (
            <Button className="h-11 rounded-full px-4" disabled={busy} onClick={() => void run(() => changeList(list.id, { shared: true }))}>
              <Link2 aria-hidden className="size-4" /> Tạo link chia sẻ
            </Button>
          )}
        </div>
        {sent && (
          <p role="status" className="text-sm break-all">
            {sent}
          </p>
        )}
      </div>
      {list.kind === "custom" &&
        (open === "rename" ? (
          <div className="space-y-1">
            <NameForm
              label="Tên mới"
              action="Đổi tên"
              start={list.name}
              onSend={async (name) => {
                await changeList(list.id, { name });
                await refresh();
                setOpen(null);
              }}
            />
            <Button variant="ghost" className="h-11 w-full" onClick={() => setOpen(null)}>
              Giữ tên cũ
            </Button>
          </div>
        ) : open === "delete" ? (
          <div role="group" aria-label="Xác nhận xoá danh sách" className="space-y-2">
            <p className="text-sm text-pretty">Xoá danh sách &quot;{list.name}&quot;? Quán vẫn còn, link đã gửi thì không mở được nữa.</p>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                className="h-11 flex-1"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await deleteList(list.id);
                    // Bỏ khỏi bộ nhớ trước khi làm mới, để không hỏi lại danh sách vừa xoá.
                    queries.removeQueries({ queryKey: ["lists", "view"] });
                    onDeleted();
                  })
                }
              >
                Xoá danh sách
              </Button>
              <Button variant="outline" className="h-11 flex-1" onClick={() => setOpen(null)}>
                Giữ lại
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-4">
            <Button variant="ghost" className="h-11 px-0 underline" onClick={() => setOpen("rename")}>
              Đổi tên
            </Button>
            <Button variant="ghost" className="h-11 px-0 underline" onClick={() => setOpen("delete")}>
              Xoá danh sách
            </Button>
          </div>
        ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

type PanelProps = {
  view: UseQueryResult<ListView>;
  rows: Row[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
  onDeleted: () => void;
  onPerson: (id: string) => void;
  /** Link người khác gửi: cần mã để báo cáo. */
  token: string | null;
};

/** Một danh sách đang xem trên bản đồ: của mình, hoặc mở từ link người khác gửi. */
export function ListPanel({ view, rows, selectedId, onSelect, onClose, onDeleted, onPerson, token }: PanelProps) {
  const account = useAccount();
  const queries = useQueryClient();
  const [reporting, setReporting] = useState(false);
  const [signIn, setSignIn] = useState<Section | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!view.data) {
    const gone = view.error instanceof ApiError && view.error.status === 404;
    return (
      <div className="space-y-3 px-4 pb-4 text-center">
        <p className="font-heading text-xl font-semibold" role={view.isError ? "alert" : "status"}>
          {!view.isError ? "Đang mở danh sách…" : gone ? "Link này không còn xem được" : "Chưa tải được danh sách"}
        </p>
        {view.isError && (
          <>
            <p className="text-sm text-pretty text-muted-foreground">{gone ? "Người gửi đã tắt link hoặc xoá danh sách." : "Kiểm tra mạng rồi thử lại."}</p>
            {!gone && (
              <Button className="h-12 w-full text-base" onClick={() => void view.refetch()}>
                Thử lại
              </Button>
            )}
          </>
        )}
        <Button variant="outline" className="h-12 w-full text-base" onClick={onClose}>
          Về khám phá
        </Button>
      </div>
    );
  }
  const { name, owner, personId, mine, own, places } = view.data;
  const drop = async (placeId: string) => {
    setError(null);
    try {
      await setInList(mine!.id, placeId, false);
      await queries.invalidateQueries({ queryKey: ["lists"] });
    } catch (failed) {
      setError((failed as Error).message);
    }
  };
  return (
    <div className="pb-3">
      <div className="space-y-2 px-4 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-heading text-2xl leading-[1.35] font-bold break-words">{name}</h1>
            <p className="text-sm text-muted-foreground">
              {own ? "Danh sách của bạn" : `Danh sách của ${owner}`} · {places.length} quán
            </p>
          </div>
          <Button variant="ghost" className="-mr-2 size-11 shrink-0 rounded-full" onClick={onClose} aria-label="Đóng danh sách">
            <X className="size-5" />
          </Button>
        </div>
        {personId && !own && (
          <Button variant="outline" className="h-11 rounded-full px-4" onClick={() => onPerson(personId)}>
            Xem trang của {owner}
          </Button>
        )}
        {mine && <Manage list={mine} onDeleted={onDeleted} />}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      {rows.length ? (
        <PlaceRows
          rows={rows}
          state="ready"
          selectedId={selectedId}
          numbered={false}
          onSelect={onSelect}
          onReset={onClose}
          onRetry={() => void view.refetch()}
          below={
            mine?.kind === "custom"
              ? (row) => (
                  <div className="px-4 pb-2">
                    <Button variant="ghost" className="h-11 px-0 underline" aria-label={`Bỏ ${row.name} khỏi danh sách`} onClick={() => void drop(row.id)}>
                      Bỏ khỏi danh sách
                    </Button>
                  </div>
                )
              : undefined
          }
        />
      ) : (
        <p className="px-4 pb-2 text-sm text-pretty text-muted-foreground">
          {mine?.kind === "custom"
            ? 'Chưa có quán nào. Mở một quán rồi bấm "Danh sách" để thêm vào đây.'
            : mine
              ? `Chưa có quán nào. Mở một quán rồi bấm "${name}" là quán vào đây.`
              : "Danh sách này chưa có quán nào."}
        </p>
      )}
      {!own && token && (
        <div className="border-t border-border px-4 pt-1">
          <button type="button" onClick={() => (account ? setReporting(true) : setSignIn("login"))} className="flex h-11 items-center gap-2 text-sm font-semibold text-link">
            <Flag aria-hidden className="size-4" /> Báo cáo danh sách này
          </button>
        </div>
      )}
      {reporting && <ReportDialog kind="list" id={token!} title={`Báo cáo danh sách của ${owner}`} note="Báo cáo tính cho người chia sẻ. Người quản trị đọc rồi mới quyết." onClose={() => setReporting(false)} />}
      {signIn && <AccountDialog section={account ? null : signIn} onSection={setSignIn} onPlace={() => {}} />}
    </div>
  );
}
