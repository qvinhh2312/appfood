"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { myConversations, openConversation, removeConversation, useAccount, type Conversation } from "@/lib/account";

type Props = { onSignIn: () => void; onOpen: (found: Conversation) => void; onRemoved: (id: string) => void };

function when(at: string) {
  const date = new Date(at);
  const day = date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}, ${day}`;
}

/** Các lần đã hỏi trợ lý. Chỉ có với người đã đăng nhập. */
export function ChatHistory({ onSignIn, onOpen, onRemoved }: Props) {
  const account = useAccount();
  const queries = useQueryClient();
  const list = useQuery({ queryKey: ["history", account?.email], queryFn: myConversations, enabled: !!account });
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!account)
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-3 text-center">
        <h3 className="font-heading text-xl font-semibold">Đăng nhập để giữ lịch sử</h3>
        <p className="max-w-xs text-sm text-pretty text-muted-foreground">Có tài khoản thì mỗi lần hỏi được cất lại, mở ra xem hoặc hỏi tiếp.</p>
        <Button className="h-12 px-5 text-base" onClick={onSignIn}>
          Đăng nhập hoặc tạo tài khoản
        </Button>
      </div>
    );

  const act = async (work: () => Promise<void>) => {
    setError(null);
    try {
      await work();
    } catch (failed) {
      setError((failed as Error).message);
    }
  };

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {list.isPending && <p className="text-sm text-muted-foreground">Đang tải lịch sử…</p>}
      {list.isError && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Chưa tải được lịch sử.</p>
          <Button className="h-11" onClick={() => void list.refetch()}>
            Thử lại
          </Button>
        </div>
      )}
      {list.data?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Chưa có lần hỏi nào được lưu.</p>}
      <ul>
        {list.data?.map((item) => (
          <li key={item.id} className="border-t border-border first:border-t-0">
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => void act(async () => onOpen(await openConversation(item.id)))} className="min-h-14 min-w-0 flex-1 rounded-lg px-2 py-2 text-left hover:bg-muted">
                <span className="line-clamp-2 text-base font-medium break-words">{item.title || "Cuộc trò chuyện"}</span>
                <span className="block text-sm text-muted-foreground">{when(item.updated_at)}</span>
              </button>
              <Button variant="ghost" className="size-11 shrink-0" aria-label={`Xoá cuộc "${item.title}"`} aria-expanded={asking === item.id} onClick={() => setAsking(asking === item.id ? null : item.id)}>
                <Trash2 aria-hidden className="size-5" />
              </Button>
            </div>
            {asking === item.id && (
              <div className="flex items-center justify-end gap-2 pb-2">
                <span className="mr-auto pl-2 text-sm">Xoá cuộc này?</span>
                <Button
                  variant="destructive"
                  className="h-11"
                  onClick={() =>
                    void act(async () => {
                      await removeConversation(item.id);
                      onRemoved(item.id);
                      setAsking(null);
                      await queries.invalidateQueries({ queryKey: ["history"] });
                    })
                  }
                >
                  Xoá
                </Button>
                <Button variant="outline" className="h-11" onClick={() => setAsking(null)}>
                  Giữ
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
