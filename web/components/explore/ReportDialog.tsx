"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { reasonsFor, report, reportReasons, type ReportKind } from "@/lib/reports";

type Props = {
  kind: ReportKind;
  id: string;
  title: string;
  /** Chuyện gì xảy ra sau khi gửi. */
  note: string;
  onClose: () => void;
  onSent?: () => void;
  /** Lý do chọn sẵn, người báo vẫn đổi được. */
  initial?: string;
};

/** Chọn một lý do, kể thêm nếu muốn. Người quản trị đọc rồi mới quyết. */
export function ReportDialog({ kind, id, title, note, onClose, onSent, initial }: Props) {
  const reasons = useQuery({ queryKey: ["report-reasons"], queryFn: reportReasons, staleTime: Infinity });
  const [reason, setReason] = useState<string | null>(initial ?? null);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setState("sending");
    setError(null);
    try {
      await report(kind, id, reason!, text);
      setState("sent");
      onSent?.();
    } catch (failed) {
      setError((failed as Error).message);
      setState("idle");
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[92dvh] gap-3 overflow-y-auto rounded-3xl sm:max-w-sm">
        <DialogTitle className="font-heading text-xl leading-snug font-bold break-words">{title}</DialogTitle>
        {state === "sent" ? (
          <>
            <DialogDescription role="status" className="text-base text-foreground">
              Đã nhận, cảm ơn bạn. {note}
            </DialogDescription>
            <Button className="h-12 text-base" onClick={onClose}>
              Đóng
            </Button>
          </>
        ) : (
          <>
            <DialogDescription>{note}</DialogDescription>
            {reasons.isPending && <p className="text-sm text-muted-foreground">Đang tải lý do…</p>}
            {reasons.isError && (
              <p role="alert" className="text-sm">
                Chưa tải được danh sách lý do.{" "}
                <button type="button" className="h-11 font-medium text-link underline" onClick={() => void reasons.refetch()}>
                  Thử lại
                </button>
              </p>
            )}
            {reasons.data && (
              <fieldset>
                <legend className="sr-only">Lý do</legend>
                {Object.entries(reasonsFor(reasons.data, kind)).map(([code, label]) => (
                  <label key={code} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 text-base has-checked:bg-muted has-checked:font-semibold">
                    <input type="radio" name="reason" value={code} checked={reason === code} onChange={() => setReason(code)} className="size-5 shrink-0 accent-primary" />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
            <label className="block space-y-1 text-sm font-medium">
              Kể thêm (không bắt buộc)
              <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={300} rows={2} className="w-full rounded-lg border border-input bg-card px-3 py-2 text-base font-normal" />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button className="h-12 text-base" disabled={!reason || state === "sending"} onClick={() => void send()}>
              {state === "sending" ? "Đang gửi…" : "Gửi báo cáo"}
            </Button>
            <Button variant="ghost" className="h-11 text-base" onClick={onClose}>
              Thôi
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
