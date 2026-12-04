"use client";

import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/lib/account";
import type { Row } from "@/lib/explore";
import { forget, remember, useDevice, type Profile } from "@/lib/me";
import { ListShelf } from "./Lists";
import { Note } from "./Note";
import { PlaceRows } from "./Places";
import { WHAT_IS_KEPT } from "./Preference";

type Props = {
  profile: UseQueryResult<Profile>;
  /** Quán muốn đi, đã đi hoặc có ghi chú. */
  rows: Row[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onExplore: () => void;
  /** Xem một danh sách đặt tên trên bản đồ. */
  onList: (id: string) => void;
};

/** "Gu của bạn": chỉ những quán bạn muốn đi, đã đi hoặc ghi chú. */
export function GuPanel({ profile, rows, selectedId, onSelect, onExplore, onList }: Props) {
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
  const title = <h1 className="font-heading text-2xl leading-tight font-bold">Gu của bạn</h1>;

  if (!device)
    return (
      <div className="space-y-3 px-4 pb-4">
        {title}
        <p className="text-sm text-pretty">Cho mình ghi nhớ thì bạn đánh dấu quán muốn đi, đã đi và ghi chú được.</p>
        <p className="text-sm text-pretty text-muted-foreground">{WHAT_IS_KEPT}</p>
        <Button className="h-12 w-full text-base" onClick={() => remember()}>
          Cho mình ghi nhớ gu
        </Button>
      </div>
    );

  const notes = profile.data?.notes ?? {};
  const has = (list: "saved" | "been", id: string) => !!profile.data?.[list]?.some((p) => p.id === id);
  const marks = (id: string) => [has("saved", id) && "Muốn đi", has("been", id) && "Đã đi"].filter(Boolean).join(" · ") || "Có ghi chú";
  return (
    <div className="pb-3">
      <div className="px-4 pb-2">{title}</div>
      <ListShelf onOpen={onList} />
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
          <p className="text-sm text-pretty">Chưa có quán nào. Mở một quán rồi bấm &quot;Muốn đi&quot; hoặc &quot;Đã đi&quot;, sau đó ghi chú được.</p>
          <Button className="h-12 w-full text-base" onClick={onExplore}>
            Đi tìm quán để lưu
          </Button>
        </div>
      ) : (
        <PlaceRows
          rows={rows}
          state="ready"
          selectedId={selectedId}
          numbered={false}
          onSelect={onSelect}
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
      {(rows.length > 0 || !account) && (
        <div className="space-y-2 border-t border-border px-4 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {confirming ? (
            <div className="space-y-2">
              <p className="text-sm">{account ? "Xoá hết quán muốn đi, đã đi và ghi chú trong tài khoản?" : "Xoá hết quán muốn đi, đã đi và ghi chú, rồi ngừng ghi nhớ?"}</p>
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
