"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, LocateFixed, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ThemeFollow } from "@/app/rieng-tu/ThemeFollow";
import { useLocation } from "@/components/explore/useLocation";
import { Button } from "@/components/ui/button";
import { ApiError, getProgress, listPlaces, nearPlaces, type AdminPlace } from "@/lib/adminApi";
import { CATEGORIES } from "@/lib/api";
import type { LatLng } from "@/lib/distance";
import type { VerifySource } from "@/lib/field";
import { formatDistance } from "@/lib/geo";
import { useDebounced } from "@/lib/useDebounced";
import { useTags } from "@/lib/useTags";
import { AdminGate } from "./AdminGate";
import { FieldForm } from "./FieldForm";

const message = (error: unknown) => (error instanceof ApiError ? error.message : error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message);

/** Đứng ở quán, bấm giờ mở cửa, mức giá và đặc điểm bằng điện thoại. */
export function FieldScreen() {
  return (
    <>
      <ThemeFollow />
      <AdminGate title="Nhập tại chỗ">{(token, signOut) => <Field key={token} token={token} onSignOut={signOut} />}</AdminGate>
    </>
  );
}

type Chosen = { place: AdminPlace | null };

function Field({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const client = useQueryClient();
  const { me, request } = useLocation();
  const [at, setAt] = useState<LatLng | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // Một buổi đi khảo sát thường cùng một cách biết, nên giữ lại cho quán sau.
  const [source, setSource] = useState<VerifySource | null>(null);
  const q = useDebounced(typed, 300).trim();

  const found = useQuery({
    queryKey: ["admin", "field", q, at],
    queryFn: () => (q ? listPlaces(token, { area: "", category: "", state: "all", q, offset: 0 }) : nearPlaces(token, at!)),
    enabled: !!q || !!at,
    retry: false,
  });
  const progress = useQuery({ queryKey: ["admin", "progress"], queryFn: () => getProgress(token), retry: false });
  const pilot = progress.data?.find((p) => p.area === "cau-giay");

  const around = async () => {
    setAsking(true);
    setProblem(null);
    setTyped("");
    try {
      setAt(await request());
      void client.invalidateQueries({ queryKey: ["admin", "field"] });
    } catch (failed) {
      setProblem(message(failed));
    } finally {
      setAsking(false);
    }
  };

  const open = (next: Chosen | null) => {
    setChosen(next);
    setSaved(null);
  };

  const error = found.error ?? progress.error;
  return (
    <main className="h-dvh overflow-y-auto bg-background text-foreground">
      <div className="mx-auto max-w-xl px-4 pb-[env(safe-area-inset-bottom)]">
        {chosen ? (
          <FieldForm
            key={chosen.place?.id ?? "new"}
            token={token}
            place={chosen.place}
            at={me ?? at}
            source={source}
            onSource={setSource}
            onBack={() => open(null)}
            onSaved={(place) => {
              setChosen(null);
              setSaved(`Đã lưu ${place.name}.`);
              void client.invalidateQueries({ queryKey: ["admin"] });
              void client.invalidateQueries({ queryKey: ["places"] });
            }}
          />
        ) : (
          <div className="space-y-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <Link href="/admin" className="flex h-11 items-center gap-2 text-base font-semibold text-link">
                <ArrowLeft aria-hidden className="size-5" /> Nhập liệu
              </Link>
              <button type="button" onClick={onSignOut} className="h-11 px-2 text-sm text-muted-foreground underline">
                Thoát
              </button>
            </div>
            <h1 className="font-heading text-2xl leading-snug font-bold">Nhập tại chỗ</h1>
            {pilot && (
              <p className="text-sm text-muted-foreground">
                Cầu Giấy: đã kiểm {pilot.verified}, có giờ mở cửa {pilot.with_hours}, có đặc điểm {pilot.with_tags}.
              </p>
            )}
            {saved && (
              <p role="status" className="rounded-2xl bg-muted px-3 py-2 text-base font-semibold">
                {saved}
              </p>
            )}
            <Button className="h-12 w-full gap-2 rounded-full text-base" disabled={asking} onClick={() => void around()}>
              <LocateFixed aria-hidden className="size-5" /> {asking ? "Đang lấy vị trí…" : "Quán quanh chỗ tôi đứng"}
            </Button>
            <p className="text-sm text-muted-foreground">Vị trí chỉ gửi về máy chủ của app để tìm quán trong 200 m.</p>
            <input type="search" aria-label="Tìm theo tên quán" placeholder="Hoặc gõ tên quán" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-12 w-full rounded-full border border-input bg-card px-4 text-base" />
            {(problem || error) && (
              <p role="alert" className="text-sm text-destructive">
                {problem ?? message(error)}{" "}
                {error instanceof ApiError && error.status === 401 && (
                  <button type="button" onClick={onSignOut} className="h-11 font-medium underline">
                    Nhập lại token
                  </button>
                )}
              </p>
            )}
            {found.isFetching && <p className="text-sm text-muted-foreground">Đang tìm…</p>}
            {found.data && !found.isFetching && (
              <>
                {found.data.places.length === 0 && <p className="text-base">{q ? "Không có quán nào tên như vậy." : "Chưa có quán nào trong 200 m."}</p>}
                <ul>
                  {found.data.places.map((p) => (
                    <li key={p.id} className="border-t border-border">
                      <PlaceRow place={p} onOpen={() => open({ place: p })} />
                    </li>
                  ))}
                </ul>
                {found.data.total > found.data.places.length && <p className="text-sm text-muted-foreground">Còn {found.data.total - found.data.places.length} quán nữa, gõ tên để lọc.</p>}
              </>
            )}
            {at ? (
              <Button variant="outline" className="h-12 w-full gap-2 rounded-full text-base" onClick={() => open({ place: null })}>
                <Plus aria-hidden className="size-5" /> Thêm quán chưa có ở đây
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Muốn thêm quán chưa có thì bấm lấy vị trí trước.</p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function PlaceRow({ place, onOpen }: { place: AdminPlace; onOpen: () => void }) {
  const tags = useTags();
  const priced = (tags.data?.[place.category] ?? []).some((g) => g.label.startsWith("Ngân sách") && g.tags.some((t) => place.tags.includes(t.key)));
  const missing = [!place.opening_hours && "giờ", !priced && "giá"].filter(Boolean).join(", ");
  return (
    <button type="button" onClick={onOpen} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-snug font-semibold break-words">{place.name}</span>
        <span className="block text-sm text-muted-foreground">
          {CATEGORIES[place.category].label}
          {place.distance_m !== null && ` · ${formatDistance(place.distance_m)}`}
          {place.status !== "open" && " · đã đóng"}
          {place.address && ` · ${place.address}`}
        </span>
        <span className="block text-sm">
          {place.verified_at ? `Đã kiểm ${new Date(place.verified_at).toLocaleDateString("vi-VN")}` : "Chưa kiểm"}
          {missing && `, thiếu ${missing}`}
        </span>
      </span>
    </button>
  );
}
