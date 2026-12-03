"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, ThumbsDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getProfile, record, remember, useDevice } from "@/lib/me";

export function useProfile() {
  const device = useDevice();
  return useQuery({ queryKey: ["me", "profile", device], queryFn: () => getProfile(device!), enabled: !!device });
}

/** Nói rõ trước khi ghi nhớ: lưu gì, gắn với đâu, bỏ thế nào. */
export const WHAT_IS_KEPT =
  "Mình sẽ nhớ quán bạn lưu, đánh dấu không hợp, mở xem, hỏi đường và chấm sao, gắn với một mã ngẫu nhiên của máy này. Không cần tên hay số điện thoại, và bạn xoá được bất cứ lúc nào ở Gu của bạn.";

/** "Lưu" và "Không hợp" trên một quán: tín hiệu rõ nhất về gu. */
export function Preference({ id, children }: { id: string; children?: React.ReactNode }) {
  const profile = useProfile();
  const queries = useQueryClient();
  const device = useDevice();
  const [asking, setAsking] = useState<"save" | "hide" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saved = !!device && !!profile.data?.saved.some((p) => p.id === id);
  const hidden = !!device && !!profile.data?.hidden.some((p) => p.id === id);

  const send = async (kind: "save" | "hide", on: boolean) => {
    setError(null);
    try {
      await record(id, kind, on);
      await queries.invalidateQueries({ queryKey: ["me"] });
    } catch (failed) {
      setError(failed instanceof TypeError ? "Không kết nối được máy chủ." : (failed as Error).message);
    }
  };
  const press = (kind: "save" | "hide") => {
    if (!device) return setAsking(kind);
    void send(kind, !(kind === "save" ? saved : hidden));
  };

  return (
    <div className="space-y-2">
      {asking && (
        <div role="group" aria-label="Cho phép ghi nhớ gu" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
          <p className="text-pretty">{WHAT_IS_KEPT}</p>
          <div className="flex gap-2">
            <Button
              className="h-11 flex-1"
              onClick={() => {
                remember();
                void send(asking, true);
                setAsking(null);
              }}
            >
              Đồng ý, ghi nhớ
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setAsking(null)}>
              Thôi
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button variant={saved ? "default" : "outline"} aria-pressed={saved} className="h-12 flex-1 gap-1.5 px-2 text-base" onClick={() => press("save")}>
          {saved ? <BookmarkCheck aria-hidden className="size-5" /> : <Bookmark aria-hidden className="size-5" />}
          {saved ? "Đã lưu" : "Lưu"}
        </Button>
        <Button variant={hidden ? "default" : "outline"} aria-pressed={hidden} className="h-12 flex-1 gap-1.5 px-2 text-base" onClick={() => press("hide")}>
          <ThumbsDown aria-hidden className="size-5" /> Không hợp
        </Button>
        {children}
      </div>
    </div>
  );
}
