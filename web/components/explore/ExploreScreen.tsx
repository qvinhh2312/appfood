"use client";

import { ChevronDown, LocateFixed, MapPin, MessageCircle, Moon, Search, Sun } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { getTags, searchPlaces } from "@/lib/api";
import { getChatStatus, searchCriteria, type RankedResult } from "@/lib/chatApi";
import type { Criteria } from "@/lib/criteria";
import type { LatLng } from "@/lib/distance";
import { browseRows, circleOf, criteriaLines, matchRows, queryKind, type Area, type Kind } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import { AreaDialog, type Point } from "./AreaDialog";
import { ChatDrawer } from "./ChatDrawer";
import { KINDS } from "./kinds";
import { PlaceDetailView, PlaceRows } from "./Places";
import { Sheet, sheetHeight, type Snap } from "./Sheet";
import { Ticket, TicketSummary, type Line } from "./Ticket";
import { useAssistant } from "./useAssistant";
import { useTheme } from "./useTheme";

const ExploreMap = dynamic(() => import("./ExploreMap"), { ssr: false });

const HOME: Area = { type: "district", name: "Cầu Giấy" };
const LIST_WIDTH = 400;
const DETAIL_WIDTH = 380;

export function ExploreScreen() {
  const [area, setArea] = useState<Area>(HOME);
  const [kinds, setKinds] = useState<Kind[]>([]);
  /** Gợi ý theo phiếu (từ trợ lý hoặc sau khi gỡ một dòng); null là đang xem tự do. */
  const [picks, setPicks] = useState<RankedResult[] | null>(null);
  const [query, setQuery] = useState("");
  const [typed, setTyped] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snap>("peek");
  const [fitKey, setFitKey] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [areaOpen, setAreaOpen] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  const [placing, setPlacing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<LatLng | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const { dark, flip } = useTheme();

  useEffect(() => {
    const measure = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Gõ xong một nhịp mới hỏi máy chủ.
  useEffect(() => {
    const timer = setTimeout(() => setTyped(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const circle = circleOf(area);
  const asKind = queryKind(typed);
  const categories = asKind ? [asKind] : kinds;
  const tags = useQuery({ queryKey: ["tags"], queryFn: getTags, staleTime: Infinity });
  const status = useQuery({ queryKey: ["chat-status"], queryFn: getChatStatus });
  const browse = useQuery({
    queryKey: ["explore", circle.lat, circle.lng, circle.radius, categories, asKind ? "" : typed],
    queryFn: ({ signal }) => searchPlaces(circle, { categories, q: asKind ? undefined : typed, limit: 200 }, signal),
    placeholderData: keepPreviousData,
  });

  const rows = useMemo(
    () =>
      picks
        ? matchRows(picks.flatMap((r) => r.matches), area, tags.data)
        : browseRows(browse.data?.places ?? [], area, tags.data),
    [picks, browse.data, area, tags.data],
  );
  const state = picks || browse.data ? "ready" : browse.isError ? "error" : "loading";
  const total = picks ? rows.length : (browse.data?.total ?? 0);
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const wide = (size?.w ?? 0) >= 768;

  // Phóng lại khi vùng, kết quả hay cỡ màn hình đổi.
  const refit = () => setFitKey((k) => k + 1);
  useEffect(() => {
    const timer = setTimeout(refit, 50);
    return () => clearTimeout(timer);
  }, [circle.lat, circle.lng, circle.radius, picks, browse.data, wide, snap === "full" ? "half" : snap]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || areaOpen || chatOpen) return;
      if (placing) setPlacing(false);
      else setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [areaOpen, chatOpen, placing]);

  const criteria = picks?.[picks.length - 1]?.criteria ?? null;
  const search = query.trim();
  const filtering = area.type === "point" || kinds.length > 0 || search !== "" || picks !== null;
  // Thu gọn vẫn phải thấy số kết quả và quán đầu tiên (hoặc nút gỡ lọc).
  const peek = (rows.length ? 188 : 248) + (filtering ? 52 : 0) + (rows[0]?.matched.length || rows[0]?.missed.length ? 48 : 0);

  const padding = !size
    ? { top: 150, bottom: 200, left: 60, right: 60 }
    : wide
      ? { top: 90, bottom: 60, left: LIST_WIDTH + 100, right: (selected && size.w >= 1100 ? DETAIL_WIDTH : 0) + 110 }
      : { top: 190, bottom: sheetHeight(snap === "full" ? "half" : snap, size.h, peek) + 70, left: 52, right: 52 };

  const assistant = useAssistant({
    circle,
    criteria,
    onArea: ({ label, lat, lng, radius_m }) => {
      setArea({ type: "point", from: "name", label, at: { lat, lng }, radius: radius_m });
      setKinds([]);
      setPicks(null);
      setSelectedId(null);
    },
    onResults: (results) => {
      setPicks(results);
      setKinds([]);
      setQuery("");
      setSelectedId(null);
    },
  });

  const moveTo = (next: Area) => {
    setArea(next);
    setPicks(null);
    setSelectedId(null);
  };

  const refine = async (next: Criteria) => {
    setPickError(null);
    setSelectedId(null);
    try {
      setPicks([await searchCriteria(circle, next)]);
    } catch {
      setPickError("Chưa lọc lại được. Bạn thử lần nữa nhé.");
    }
  };

  const select = (id: string) => {
    setSelectedId(id);
    if (!wide) setSnap("half");
  };

  const choosePoint = (next: Point) => {
    setPoint(next);
    setPlacing(false);
    setAreaOpen(true);
  };

  const locate = () => {
    setError(null);
    if (!navigator.geolocation) return setError("Trình duyệt này không hỗ trợ định vị.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const at = { lat: coords.latitude, lng: coords.longitude };
        setMe(at);
        setLocating(false);
        choosePoint({ from: "me", label: "Quanh vị trí của bạn", at });
      },
      () => {
        setLocating(false);
        setError("Không lấy được vị trí. Hãy cho phép định vị, hoặc ghim một điểm.");
        setAreaOpen(true);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const reset = () => {
    moveTo(HOME);
    setKinds([]);
    setQuery("");
    setMe(null);
    setSnap("peek");
  };

  const areaTitle = area.type === "district" ? area.name : area.from === "me" ? "Quanh bạn" : area.from === "pin" ? "Quanh ghim" : area.label;
  const areaLabel = area.type === "district" ? area.name : `${areaTitle}, ${formatDistance(area.radius)}`;
  const lines: Line[] = [
    { key: "area", label: areaLabel, onRemove: area.type === "point" ? () => moveTo(HOME) : undefined },
    ...kinds.map((k) => ({
      key: k,
      label: KINDS[k].label,
      onRemove: () => setKinds((l) => l.filter((x) => x !== k)),
    })),
    ...(criteria
      ? [
          { key: "category", label: KINDS[criteria.category].label, onRemove: () => setPicks(null) },
          ...criteriaLines(criteria, tags.data).map((l) => ({ key: l.key, label: l.label, onRemove: () => refine(l.remove) })),
        ]
      : []),
    ...(search ? [{ key: "query", label: `Tìm "${search}"`, onRemove: () => setQuery("") }] : []),
  ];
  const compact = !wide && (snap === "peek" || (snap === "half" && lines.length > 3));

  const header = (
    <div className="space-y-2 px-4 pb-2">
      {filtering && (compact ? <TicketSummary lines={lines} onOpen={() => setSnap(lines.length > 3 ? "full" : "half")} /> : <Ticket lines={lines} onClear={reset} />)}
      <h1 className="font-heading text-xl font-bold" aria-live="polite">
        {state === "ready" ? `${total} ${picks ? "gợi ý" : "địa điểm"}` : "Địa điểm"}{" "}
        {area.type === "district" ? `ở ${area.name}` : area.from === "me" ? "quanh bạn" : area.from === "pin" ? "quanh ghim" : `quanh ${area.label}`}
      </h1>
      {pickError && (
        <p role="alert" className="text-sm text-destructive">
          {pickError}
        </p>
      )}
      {!compact && (
        <div className="space-y-1 text-sm text-pretty text-muted-foreground">
          {picks ? (
            <>
              {picks.flatMap((r) => r.notes).map((note) => (
                <p key={note}>{note}</p>
              ))}
              <button type="button" className="h-11 font-medium text-link underline" onClick={() => setPicks(null)}>
                Xem mọi quán quanh đây
              </button>
            </>
          ) : (
            <p>
              Chưa có điểm đánh giá. Quán được nhắc nhiều đứng trước, rồi tới gần tâm.
              {total > rows.length && ` Mình đang xếp trong ${rows.length} quán gần tâm nhất.`}
            </p>
          )}
        </div>
      )}
    </div>
  );

  const list = (
    <PlaceRows rows={rows} state={state} selectedId={selectedId} onSelect={select} onReset={reset} onRetry={() => browse.refetch()} />
  );

  return (
    <main className="explore relative h-dvh w-full overflow-hidden bg-background text-foreground">
      <div className="absolute inset-0">
        {dark !== null && (
          <ExploreMap
            rows={rows}
            area={area}
            selectedId={selected?.id ?? null}
            dark={dark}
            placing={placing}
            padding={padding}
            fitKey={fitKey}
            me={me}
            pending={areaOpen ? (point?.at ?? null) : null}
            fitRows={picks !== null || typed !== ""}
            onSelect={select}
            onDrop={(at) => choosePoint({ from: "pin", label: "Quanh điểm bạn ghim", at })}
          />
        )}
      </div>

      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 space-y-2 p-3 pb-0 md:w-[400px]">
        <div className="enamel pointer-events-auto flex h-14 items-center gap-2 bg-primary pr-1.5 pl-3 text-primary-foreground">
          <Search aria-hidden className="size-5 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setSelectedId(null);
              setPicks(null);
              setQuery(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.currentTarget.blur();
              if (!wide) setSnap("half");
            }}
            aria-label="Tìm quán theo tên hoặc đường"
            placeholder="Tìm quán, tên đường"
            className="h-11 min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-white/90 focus-visible:outline-2 focus-visible:outline-sign"
          />
          <button
            type="button"
            onClick={() => {
              setPoint(null);
              setError(null);
              setAreaOpen(true);
            }}
            aria-label={`Đổi vùng tìm. Đang xem ${areaLabel}`}
            className="flex h-11 max-w-36 shrink-0 items-center gap-1 rounded-[4px] bg-white px-2.5 text-[#12469B]"
          >
            {area.type === "district" ? (
              <span className="font-heading truncate text-lg font-semibold">{area.name}</span>
            ) : (
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span className="max-w-full truncate text-sm">{areaTitle}</span>
                <span className="font-heading text-base font-semibold">{formatDistance(area.radius)}</span>
              </span>
            )}
            <ChevronDown aria-hidden className="size-4 shrink-0" />
          </button>
        </div>
        <div className="pointer-events-auto grid grid-cols-5 gap-1 rounded-lg bg-card p-1 shadow-md" role="group" aria-label="Chú thích màu và lọc theo loại">
          {(Object.keys(KINDS) as Kind[]).map((k) => {
            const { label, short, plate, icon: Icon } = KINDS[k];
            const on = kinds.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-label={label}
                aria-pressed={on}
                onClick={() => {
                  setSelectedId(null);
                  setPicks(null);
                  setKinds((l) => (on ? l.filter((x) => x !== k) : [...l, k]));
                }}
                className={`flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-[6px] border-2 text-sm leading-tight font-medium ${
                  on ? "border-foreground bg-muted" : "border-transparent hover:bg-muted"
                }`}
              >
                <span className={`flex h-6 w-9 items-center justify-center rounded-[4px] ${plate}`}>
                  <Icon aria-hidden className="size-4" />
                </span>
                <span>{short}</span>
              </button>
            );
          })}
        </div>
      </div>

      {placing && (
        <div role="status" className="fixed inset-x-3 top-36 z-30 mx-auto flex max-w-sm items-center justify-between gap-2 rounded-lg bg-sign py-1 pr-1 pl-3 text-sm font-semibold text-sign-foreground shadow-lg">
          Chạm vào bản đồ để ghim
          <Button variant="ghost" className="h-11 px-3" onClick={() => setPlacing(false)}>
            Thôi
          </Button>
        </div>
      )}

      {/* Nút bản đồ: điện thoại là một hàng ngay trên sheet để không che ghim; máy tính ở góc phải. */}
      {(!selected || wide) && (wide || snap !== "full") && size && (
        <div
          className={`pointer-events-none fixed z-20 flex gap-2 transition-[bottom,right] duration-180 *:pointer-events-auto ${
            wide ? "flex-col items-end" : "inset-x-3 items-center"
          }`}
          style={
            wide
              ? { bottom: 24, right: selected && size.w >= 1100 ? DETAIL_WIDTH + 24 : 16 }
              : { bottom: sheetHeight(snap, size.h, peek) + 10 }
          }
        >
          <MapButton label={dark ? "Chuyển giao diện sáng" : "Chuyển giao diện tối"} onClick={flip}>
            {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </MapButton>
          <MapButton label="Ghim một điểm" onClick={() => setPlacing((p) => !p)} pressed={placing}>
            <MapPin className="size-5" />
          </MapButton>
          <MapButton label="Dùng vị trí của tôi" onClick={locate}>
            <LocateFixed className="size-5" />
          </MapButton>
          <Button
            className="enamel ml-auto h-12 gap-2 bg-food px-4 text-base font-semibold text-white hover:bg-food/90"
            onClick={() => setChatOpen(true)}
          >
            <MessageCircle className="size-5" />
            Hỏi trợ lý
          </Button>
        </div>
      )}

      {size &&
        (wide ? (
          <>
            <section aria-label="Danh sách địa điểm" className="fixed top-36 bottom-3 left-3 z-20 flex flex-col overflow-hidden rounded-[14px] bg-card shadow-xl" style={{ width: LIST_WIDTH - 24 }}>
              <div className="min-h-0 flex-1 overflow-y-auto pt-3">
                <div className="border-b border-border">{header}</div>
                {list}
              </div>
            </section>
            {selected && (
              <aside aria-label="Chi tiết quán" className="fixed top-3 right-3 bottom-3 z-40 overflow-y-auto rounded-[14px] bg-card pt-3 shadow-xl" style={{ width: DETAIL_WIDTH }}>
                <PlaceDetailView row={selected} back={false} onClose={() => setSelectedId(null)} />
              </aside>
            )}
          </>
        ) : (
          <Sheet snap={snap} viewport={size.h} peek={peek} onSnap={setSnap}>
            {selected ? (
              <PlaceDetailView row={selected} back onClose={() => setSelectedId(null)} />
            ) : (
              <>
                {header}
                {list}
              </>
            )}
          </Sheet>
        ))}

      <AreaDialog
        open={areaOpen}
        area={area}
        kinds={kinds}
        point={point}
        locating={locating}
        error={error}
        onOpenChange={(open) => {
          setAreaOpen(open);
          if (!open) setPoint(null);
        }}
        onDistrict={(name) => {
          moveTo({ type: "district", name });
          setAreaOpen(false);
        }}
        onLocate={locate}
        onPickOnMap={() => {
          setAreaOpen(false);
          setPlacing(true);
          setSnap("peek");
        }}
        onConfirm={(next, chosen) => {
          moveTo(next);
          setKinds(chosen);
          setPoint(null);
          setAreaOpen(false);
          // Vùng mới: để lộ bản đồ, kèm số kết quả và quán đầu tiên.
          setSnap("peek");
        }}
      />
      <ChatDrawer
        open={chatOpen}
        side={wide}
        enabled={status.isPending ? null : (status.data?.enabled ?? false)}
        assistant={assistant}
        resultCount={rows.length}
        onOpenChange={(open) => {
          setChatOpen(open);
          if (!open && assistant.messages.length > 1 && !wide) setSnap("half");
        }}
      />
    </main>
  );
}

function MapButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex size-11 items-center justify-center rounded-lg shadow-lg ${pressed ? "bg-sign text-sign-foreground" : "bg-card text-card-foreground"}`}
    >
      {children}
    </button>
  );
}
