"use client";

import { Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** iPhone không cho trang web tự mở hộp cài, nên chỉ từng bước. */
export function InstallDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="gap-3 rounded-3xl sm:max-w-md">
        <div className="flex items-start justify-between gap-2">
          <div>
            <DialogTitle className="font-heading text-2xl leading-snug font-bold">Cài vào iPhone</DialogTitle>
            <DialogDescription>Mở trang này bằng Safari rồi làm hai bước.</DialogDescription>
          </div>
          <DialogClose asChild>
            <Button variant="ghost" className="-mt-1 -mr-1 size-11 shrink-0" aria-label="Đóng">
              <X className="size-5" />
            </Button>
          </DialogClose>
        </div>
        <ol className="space-y-2">
          <li className="flex items-center gap-3 rounded-2xl bg-muted p-3 text-base">
            <Share aria-hidden className="size-6 shrink-0" /> 1. Bấm nút Chia sẻ của Safari.
          </li>
          <li className="flex items-center gap-3 rounded-2xl bg-muted p-3 text-base">
            <SquarePlus aria-hidden className="size-6 shrink-0" /> 2. Chọn “Thêm vào MH chính”, rồi bấm “Thêm”.
          </li>
        </ol>
      </DialogContent>
    </Dialog>
  );
}
