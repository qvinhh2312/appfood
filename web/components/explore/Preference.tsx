"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getProfile, record, remember, useDevice } from "@/lib/me";
import { logTouch } from "@/lib/searchLog";
import { ListButton } from "./ListPicker";

export function useProfile() {
  const device = useDevice();
  return useQuery({ queryKey: ["me", "profile", device], queryFn: () => getProfile(device!), enabled: !!device });
}

/** Nói rõ trước khi ghi nhớ: lưu gì, gắn với đâu, ai thấy, bỏ thế nào. */
export const WHAT_IS_KEPT =
  "Mình sẽ nhớ quán bạn muốn đi, đã đi, đánh dấu không hợp, mở xem, hỏi đường và chấm sao, gắn với một mã ngẫu nhiên của máy này. Không cần tên hay số điện thoại. Người khác chỉ thấy quán muốn đi và đã đi khi bạn có tài khoản và tự bật công khai hồ sơ. Bạn xoá được bất cứ lúc nào ở Gu của bạn.";

type Mark = "save" | "been" | "hide";

/** "Muốn đi", "Đã đi", "Không hợp": tín hiệu rõ nhất về gu. */
function useMarks(id: string) {
  const profile = useProfile();
  const queries = useQueryClient();
  const device = useDevice();
  const [asking, setAsking] = useState<Mark | null>(null);
  const [error, setError] = useState<string | null>(null);
  const has = (list: "saved" | "been" | "hidden") => !!device && !!profile.data?.[list]?.some((p) => p.id === id);
  const on: Record<Mark, boolean> = { save: has("saved"), been: has("been"), hide: has("hidden") };

  const send = async (kind: Mark, value: boolean) => {
    setError(null);
    try {
      await record(id, kind, value);
      if (value) logTouch(id, kind === "hide" ? "dismiss" : kind);
      await Promise.all([queries.invalidateQueries({ queryKey: ["me"] }), queries.invalidateQueries({ queryKey: ["people"] })]);
    } catch (failed) {
      setError(failed instanceof TypeError ? "Không kết nối được máy chủ." : (failed as Error).message);
    }
  };
  const press = (kind: Mark) => {
    if (!device) return setAsking(kind);
    void send(kind, !on[kind]);
  };

  const prompt = (
    <>
      {asking && (
        <div role="group" aria-label="Cho phép ghi nhớ gu" className="space-y-2 rounded-2xl bg-muted p-3 text-sm">
          <p className="text-pretty">{WHAT_IS_KEPT}</p>
          <div className="flex gap-2">
            <Button
              className="h-11 flex-1 rounded-full"
              onClick={() => {
                remember();
                void send(asking, true);
                setAsking(null);
              }}
            >
              Đồng ý, ghi nhớ
            </Button>
            <Button variant="outline" className="h-11 rounded-full" onClick={() => setAsking(null)}>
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
    </>
  );
  return { on, press, prompt };
}

/** Nút tròn dưới tên quán, giống sổ "muốn xem, đã xem", kèm nút thêm vào danh sách tự đặt. */
export function Marks({ id }: { id: string }) {
  const { on, press, prompt } = useMarks(id);
  const items = [
    { kind: "save" as const, icon: Bookmark, label: on.save ? "Đã lưu" : "Muốn đi", fill: on.save },
    { kind: "been" as const, icon: Check, label: "Đã đi", fill: false },
  ];
  return (
    <div className="space-y-2">
      <div className="flex gap-5">
        {items.map(({ kind, icon: Icon, label, fill }) => (
          <button key={kind} type="button" aria-pressed={on[kind]} onClick={() => press(kind)} className="group flex min-w-16 flex-col items-center gap-1 rounded-2xl">
            <span className={`flex size-14 items-center justify-center rounded-full border-2 ${on[kind] ? "border-foreground bg-pink text-pink-foreground" : "border-input bg-card group-hover:bg-muted"}`}>
              <Icon aria-hidden className={`size-6 ${fill ? "fill-current" : ""}`} strokeWidth={kind === "been" ? 3 : 2} />
            </span>
            <span className="text-sm font-semibold">{label}</span>
          </button>
        ))}
        <ListButton key={id} id={id} />
      </div>
      {prompt}
    </div>
  );
}

/** Hàng nút nổi ở đáy thẻ quán: "Không hợp" kèm các việc khác. */
export function ActionPills({ id, children }: { id: string; children?: React.ReactNode }) {
  const { on, press, prompt } = useMarks(id);
  return (
    <div className="space-y-2">
      {prompt}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto p-1">
        {children}
        <Button variant={on.hide ? "default" : "outline"} aria-pressed={on.hide} className="h-12 shrink-0 gap-1.5 rounded-full px-3 text-sm" onClick={() => press("hide")}>
          Không hợp
        </Button>
      </div>
    </div>
  );
}
