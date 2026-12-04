"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ListPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAccount } from "@/lib/account";
import { createList, myLists, setInList, type PlaceList } from "@/lib/lists";
import { logTouch } from "@/lib/searchLog";
import { AccountDialog, type Section } from "./AccountDialog";

export const FIELD = "h-12 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-base";

/** Một ô tên, dùng để tạo hoặc đổi tên danh sách. Lỗi của máy chủ hiện ngay dưới. */
export function NameForm({ label, action, start = "", onSend }: { label: string; action: string; start?: string; onSend: (name: string) => Promise<void> }) {
  const [name, setName] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(name.trim());
      setName("");
    } catch (failed) {
      setError((failed as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={send} className="space-y-2">
      <label className="block space-y-1 text-sm font-medium">
        {label}
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Cuối tuần, Hẹn hò…" className={`${FIELD} font-normal`} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-12 w-full text-base" disabled={!name.trim() || busy}>
        {busy ? "Đang lưu…" : action}
      </Button>
    </form>
  );
}

type PickerProps = { placeId: string; onClose: () => void; title?: string; done?: string };

export function Picker({ placeId, onClose, title = "Thêm vào danh sách", done = "Xong" }: PickerProps) {
  const account = useAccount();
  const queries = useQueryClient();
  const lists = useQuery({ queryKey: ["lists", account?.id, placeId], queryFn: () => myLists(placeId) });
  /** Ô vừa bấm, đổi ngay trong lúc chờ máy chủ; hỏng thì trở về như cũ. */
  const [sending, setSending] = useState<{ id: string; on: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: ["lists"] });
  const put = async (list: PlaceList, on: boolean) => {
    setSending({ id: list.id, on });
    setError(null);
    try {
      await setInList(list.id, placeId, on);
      if (on) logTouch(placeId, "save");
      await refresh();
    } catch (failed) {
      setError((failed as Error).message);
    } finally {
      setSending(null);
    }
  };
  const own = lists.data ?? [];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[92dvh] gap-3 overflow-y-auto rounded-3xl sm:max-w-sm">
        <DialogTitle className="font-heading text-xl leading-snug font-bold">{title}</DialogTitle>
        <DialogDescription>Gom quán theo ý bạn. Danh sách để riêng tư tới khi bạn tạo link chia sẻ.</DialogDescription>
        {lists.isPending && <p className="text-sm text-muted-foreground">Đang tải danh sách…</p>}
        {lists.isError && (
          <p role="alert" className="text-sm">
            Chưa tải được danh sách.{" "}
            <button type="button" className="h-11 font-medium text-link underline" onClick={() => void lists.refetch()}>
              Thử lại
            </button>
          </p>
        )}
        {lists.data && !own.length && <p className="text-sm text-muted-foreground">Bạn chưa tự đặt danh sách nào.</p>}
        {own.length > 0 && (
          <ul>
            {own.map((list) => (
              <li key={list.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 text-base has-checked:bg-muted has-checked:font-semibold">
                  <input
                    type="checkbox"
                    checked={sending?.id === list.id ? sending.on : list.has}
                    disabled={!!sending}
                    onChange={(e) => void put(list, e.target.checked)}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1 break-words">{list.name}</span>
                  <span className="shrink-0 text-sm font-normal text-muted-foreground">{list.count} quán</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {lists.data && (
          <NameForm
            label="Tên danh sách mới"
            action="Tạo và thêm quán này"
            onSend={async (name) => {
              const made = await createList(name);
              await setInList(made.id, placeId, true);
              logTouch(placeId, "save");
              await refresh();
            }}
          />
        )}
        <Button variant="ghost" className="h-11 text-base" onClick={onClose}>
          {done}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** Việc phụ trên trang quán. Danh sách cần tài khoản. */
export function ListButton({ id }: { id: string }) {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [signIn, setSignIn] = useState<Section | null>(null);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => (account ? setOpen(true) : setSignIn("login"))} className="flex h-11 items-center gap-2 text-sm font-semibold text-link">
        <ListPlus aria-hidden className="size-4" /> Thêm vào danh sách
      </button>
      {open && account && <Picker placeId={id} onClose={() => setOpen(false)} />}
      {signIn && <AccountDialog section={account ? null : signIn} onSection={setSignIn} onPlace={() => {}} />}
    </>
  );
}
