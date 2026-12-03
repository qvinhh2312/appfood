"use client";

import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Row } from "@/lib/explore";
import { forget, remember, useDevice, type Profile, type Suggestions } from "@/lib/me";
import { PlaceRows } from "./Places";
import { WHAT_IS_KEPT } from "./Preference";

type Props = {
  profile: UseQueryResult<Profile>;
  suggestions: UseQueryResult<Suggestions>;
  rows: Row[];
  saved: Row[];
  where: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onExplore: () => void;
};

/** "Gu của bạn": gợi ý lai (đặc điểm bạn thích, và người cùng gu), nói rõ đang dựa vào đâu. */
export function GuPanel({ profile, suggestions, rows, saved, where, selectedId, onSelect, onExplore }: Props) {
  const device = useDevice();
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
  const list = { selectedId, onSelect, onReset: onExplore, onRetry: () => void suggestions.refetch() };
  const title = <h1 className="font-heading text-2xl leading-tight font-bold">Gu của bạn</h1>;

  if (!device)
    return (
      <div className="space-y-3 px-4 pb-4">
        {title}
        <p className="text-sm text-pretty">Cho mình nhớ gu thì lần sau mình gợi ý quán giống chỗ bạn thích, và chỗ người cùng gu hay lui tới.</p>
        <p className="text-sm text-pretty text-muted-foreground">{WHAT_IS_KEPT}</p>
        <Button className="h-12 w-full text-base" onClick={() => remember()}>
          Cho mình ghi nhớ gu
        </Button>
      </div>
    );

  const known = profile.data?.known ?? 0;
  const failed = profile.isError || suggestions.isError;
  return (
    <div className="pb-3">
      <div className="space-y-2 px-4 pb-3">
        {title}
        {failed ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>Chưa tải được gu của bạn.</p>
            <Button
              className="h-11"
              onClick={() => {
                void profile.refetch();
                void suggestions.refetch();
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : !profile.data ? (
          <p className="text-sm text-muted-foreground">Đang xem lại gu của bạn…</p>
        ) : known === 0 ? (
          <>
            <p className="text-sm text-pretty">Mình chưa biết gu của bạn. Mở vài quán rồi bấm &quot;Lưu&quot; ở chỗ bạn thích.</p>
            <Button className="h-12 w-full text-base" onClick={onExplore}>
              Đi tìm quán để lưu
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-pretty">
              Đoán từ {known} quán bạn đã lưu, xem hoặc chấm cao.{" "}
              {profile.data.likes.length ? `Chỗ bạn thích hay có: ${profile.data.likes.join(", ")}.` : "Mấy quán đó chưa được gắn đặc điểm nên mình chưa so được."}
            </p>
            <p className="text-sm text-pretty text-muted-foreground">
              {suggestions.data?.community
                ? "Có gợi ý đến từ những người thích chung quán với bạn."
                : "Gợi ý từ người cùng gu: chưa đủ người thích chung quán với bạn nên chưa dùng tới."}
            </p>
          </>
        )}
      </div>
      {!failed && known > 0 && (
        <section aria-label={`Hợp gu ${where}`}>
          <h2 className="font-heading px-4 text-xl font-semibold">Hợp gu {where}</h2>
          {suggestions.data && !rows.length ? (
            <p className="px-4 py-2 text-sm text-pretty text-muted-foreground">Chưa có quán mới nào ở đây đủ giống gu của bạn. Thử đổi vùng tìm.</p>
          ) : (
            <PlaceRows {...list} rows={rows} state={suggestions.data ? "ready" : "loading"} numbered />
          )}
        </section>
      )}
      {saved.length > 0 && (
        <section aria-label="Quán đã lưu" className="border-t border-border pt-2">
          <h2 className="font-heading px-4 text-xl font-semibold">Đã lưu</h2>
          <PlaceRows {...list} rows={saved} state="ready" numbered={false} />
        </section>
      )}
      <div className="space-y-2 border-t border-border px-4 pt-3">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {confirming ? (
          <div className="space-y-2">
            <p className="text-sm">Xoá hết quán đã lưu và lịch sử gu, rồi ngừng ghi nhớ?</p>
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
            Xoá và ngừng ghi nhớ gu
          </Button>
        )}
      </div>
    </div>
  );
}
