"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/lib/account";
import { getProfile, record, remember, useDevice } from "@/lib/me";
import { logTouch } from "@/lib/searchLog";
import { AccountDialog, type Section } from "./AccountDialog";
import { Picker } from "./ListPicker";

export function useProfile() {
  const device = useDevice();
  return useQuery({ queryKey: ["me", "profile", device], queryFn: () => getProfile(device!), enabled: !!device });
}

/** Nói rõ trước khi ghi nhớ: lưu gì, gắn với đâu, ai thấy, bỏ thế nào. */
export const WHAT_IS_KEPT =
  "Mình nhớ quán bạn thích, không thích, mở xem, hỏi đường, chấm sao theo một mã ngẫu nhiên của máy này, không cần tên. Chỉ bạn thấy, xoá được ở mục Gu.";

/** "save" là thích, "hide" là không thích. */
export type Mark = "save" | "hide";

const SAID: Record<Mark, string> = {
  save: "Đã thích. Quán nằm trong Gu, chỉ mình bạn thấy.",
  hide: "Ok, mình không gợi ý quán này cho bạn nữa. Đổi ý thì vào Gu.",
};

/** Thích và không thích: tín hiệu rõ nhất về gu. */
export function useMarks(id: string) {
  const profile = useProfile();
  const queries = useQueryClient();
  const device = useDevice();
  const [asking, setAsking] = useState<Mark | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Vừa bấm thích: mời xếp quán vào một danh sách. */
  const [filing, setFiling] = useState(false);
  const [signIn, setSignIn] = useState<Section | null>(null);
  const account = useAccount();
  const has = (list: "saved" | "hidden") => !!device && !!profile.data?.[list]?.some((p) => p.id === id);
  const on: Record<Mark, boolean> = { save: has("saved"), hide: has("hidden") };

  const send = async (kind: Mark, value: boolean) => {
    setError(null);
    setSaid(null);
    setFiling(false);
    try {
      await record(id, kind, value);
      if (value) logTouch(id, kind === "hide" ? "dismiss" : "save");
      await queries.invalidateQueries({ queryKey: ["me"] });
      if (value) setSaid(SAID[kind]);
      if (value && kind === "save") setFiling(true);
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
      {said && (
        <p role="status" className="px-2 text-sm text-pretty">
          {said}
        </p>
      )}
      {filing && account && <Picker placeId={id} title="Cho quán này vào danh sách nào?" done="Xong" onClose={() => setFiling(false)} />}
      {filing && !account && (
        <div role="group" aria-label="Xếp vào danh sách" className="space-y-2 rounded-2xl bg-muted p-3 text-sm">
          <p className="text-pretty">Muốn xếp quán này vào danh sách riêng (cuối tuần, hẹn hò…) thì đăng nhập nha.</p>
          <div className="flex gap-2">
            <Button className="h-11 flex-1 rounded-full" onClick={() => setSignIn("login")}>
              Đăng nhập
            </Button>
            <Button variant="outline" className="h-11 rounded-full" onClick={() => setFiling(false)}>
              Để sau
            </Button>
          </div>
        </div>
      )}
      {signIn && <AccountDialog section={account ? null : signIn} onSection={setSignIn} onPlace={() => {}} />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
  return { on, press, prompt };
}

const CHOICES = [
  { kind: "save" as const, icon: ThumbsUp, label: "Thích" },
  { kind: "hide" as const, icon: ThumbsDown, label: "Không thích" },
];

/** Hàng nút nổi ở đáy thẻ quán: các việc làm ngay, rồi thích và không thích. */
export function ActionPills({ id, children }: { id: string; children?: React.ReactNode }) {
  const { on, press, prompt } = useMarks(id);
  return (
    <div className="space-y-2">
      {prompt}
      <div className="flex items-center gap-2 p-1">
        {children}
        {CHOICES.map(({ kind, icon: Icon, label }) => (
          <Button
            key={kind}
            variant="outline"
            aria-label={label}
            title={label}
            aria-pressed={on[kind]}
            className={`size-12 shrink-0 rounded-full ${on[kind] ? (kind === "save" ? "border-food bg-food text-white hover:bg-food hover:text-white dark:border-food dark:bg-food dark:hover:bg-food" : "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground") : ""}`}
            onClick={() => press(kind)}
          >
            <Icon aria-hidden className={`size-5 ${on[kind] ? "fill-current" : ""}`} />
          </Button>
        ))}
      </div>
    </div>
  );
}
