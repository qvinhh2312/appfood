"use client";

import { LocateFixed, Route, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { findStart } from "@/lib/api";
import type { LatLng } from "@/lib/distance";

/** "me" đi theo vị trí thật; "spot" là địa chỉ người dùng gõ. */
export type Origin = { kind: "me" } | { kind: "spot"; label: string; at: LatLng; approximate: boolean };

export const originLabel = (origin: Origin) =>
  origin.kind === "me" ? "chỗ bạn" : `${origin.label}${origin.approximate ? " (ước chừng)" : ""}`;

export type Distances = {
  origin: Origin | null;
  /** Danh sách đang đo từ đâu khi chưa chọn điểm đi; null là chưa đo. */
  centre: string | null;
  locate: () => Promise<LatLng>;
  onOrigin: (origin: Origin | null) => void;
};

/** Hỏi đi từ đâu: vị trí của bạn hoặc gõ địa chỉ. */
export function OriginForm({ distances, onDone }: { distances: Distances; onDone?: () => void }) {
  const { origin, centre, locate, onOrigin } = distances;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"me" | "spot" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (kind: "me" | "spot", find: () => Promise<Origin>) => {
    setBusy(kind);
    setError(null);
    try {
      onOrigin(await find());
      onDone?.();
    } catch (failed) {
      setError((failed as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        className="h-12 w-full gap-2 text-base"
        disabled={busy !== null}
        onClick={() =>
          void choose("me", async () => {
            await locate();
            return { kind: "me" };
          })
        }
      >
        <LocateFixed aria-hidden className="size-5" /> {busy === "me" ? "Đang định vị…" : "Dùng vị trí của tôi"}
      </Button>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const typed = text.trim();
          if (typed.length < 2 || busy) return;
          void choose("spot", async () => {
            const found = await findStart(typed);
            return { kind: "spot", label: found.label, at: { lat: found.lat, lng: found.lng }, approximate: found.approximate };
          });
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} aria-label="Địa chỉ bạn đi từ đó" placeholder="Địa chỉ, tên đường…" className="h-11 min-w-0 text-base" />
        <Button type="submit" variant="outline" className="h-11 shrink-0 px-3" disabled={busy !== null || text.trim().length < 2}>
          {busy === "spot" ? "Đang tìm…" : "Đo từ đây"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-pretty text-destructive">
          {error}
        </p>
      )}
      <p className="text-sm text-pretty text-muted-foreground">
        Km là đường chim bay. Vị trí của bạn chỉ dùng ngay trên máy để đo; địa chỉ bạn gõ được gửi tới máy chủ của app để tìm chỗ.
      </p>
      {origin && centre && (
        <Button
          type="button"
          variant="ghost"
          className="h-11 w-full underline"
          onClick={() => {
            onOrigin(null);
            onDone?.();
          }}
        >
          Đo lại từ {centre}
        </Button>
      )}
    </div>
  );
}

/** Một dòng nói km đang tính từ đâu, chạm để đổi. */
export function OriginBar({ distances, text }: { distances: Distances; text?: string }) {
  const [open, setOpen] = useState(false);
  const { origin, centre } = distances;
  const from = origin ? originLabel(origin) : centre;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-11 min-w-0 items-center gap-1.5 py-1 text-left text-sm font-semibold text-link">
        <Route aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 break-words">{text ?? (from ? `Km từ ${from} · Đổi` : "Bạn đi từ đâu?")}</span>
      </button>
      {open && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent showCloseButton={false} className="max-h-[88dvh] gap-3 overflow-y-auto rounded-3xl sm:max-w-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <DialogTitle className="font-heading text-2xl leading-snug font-bold">Bạn di chuyển từ đâu?</DialogTitle>
                <DialogDescription>Chọn rồi mình đo khoảng cách tới từng quán.</DialogDescription>
              </div>
              <DialogClose asChild>
                <Button variant="ghost" className="-mt-1 -mr-1 size-11 shrink-0" aria-label="Đóng">
                  <X className="size-5" />
                </Button>
              </DialogClose>
            </div>
            <OriginForm distances={distances} onDone={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
