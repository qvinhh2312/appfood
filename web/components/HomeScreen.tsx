"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CATEGORIES,
  reverseGeocode,
  searchPlaces,
  type Category,
  type Place,
} from "@/lib/api";
import {
  DEFAULT_RADIUS,
  formatDistance,
  MAX_RADIUS,
  MIN_RADIUS,
  QUICK_RADII,
  type Area,
  type LatLng,
} from "@/lib/geo";
import type { RankedResult } from "@/lib/chatApi";
import { addArea, loadAreas, storeAreas, type SavedArea } from "@/lib/history";
import { toSuggestions } from "@/lib/suggestions";
import { useDebounced } from "@/lib/useDebounced";
import { BottomSheet, type Snap } from "./BottomSheet";
import { ChatPanel } from "./chat/ChatPanel";
import { PlaceList } from "./PlaceList";
import { SearchBar } from "./SearchBar";
import { SubmitLink } from "./SubmitLink";
import { SuggestionPanel } from "./SuggestionPanel";
import { Trending } from "./Trending";

const MapView = dynamic(() => import("./MapView"), { ssr: false });

// 144 Xuân Thủy, Cầu Giấy: dùng khi chưa được phép lấy GPS.
const START: Area = { lat: 21.0368, lng: 105.7826, radius: DEFAULT_RADIUS };
const SEARCH_DELAY_MS = 300;
// Chỉ ghi lịch sử khi vùng đứng yên, để kéo thanh trượt không sinh hàng loạt dòng.
const HISTORY_DELAY_MS = 3000;
const FEW_PLACES = 5;
const PANEL_WIDTH = 340;
// Đủ chỗ cho cột chat, danh sách bên phải và bản đồ ở giữa. Khớp lớp min-[1100px] trong thẻ quán.
const WIDE_PX = 1100;
const NONE: never[] = [];

export function HomeScreen() {
  const [area, setArea] = useState<Area>(START);
  const [fitKey, setFitKey] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [openNow, setOpenNow] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [snap, setSnap] = useState<Snap>("half");
  const [tab, setTab] = useState<"list" | "chat">("list");
  const [selected, setSelected] = useState<Place | null>(null);
  const [history, setHistory] = useState<SavedArea[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [bottomInset, setBottomInset] = useState(0);
  const [results, setResults] = useState<RankedResult[]>([]);
  const [panelOpen, setPanelOpen] = useState(true);
  const [wide, setWide] = useState(false);
  // Chỉ lưu vùng do người dùng chủ động chọn, không lưu vùng mặc định lúc mở app.
  const touched = useRef(false);

  const settled = useDebounced(area, SEARCH_DELAY_MS);

  const result = useQuery({
    queryKey: ["places", settled, categories, openNow],
    queryFn: ({ signal }) =>
      searchPlaces(settled, { categories, openNow }, signal),
    placeholderData: keepPreviousData,
  });
  const places = result.data?.places ?? [];

  const address = useQuery({
    queryKey: ["reverse", settled.lat, settled.lng],
    queryFn: ({ signal }) => reverseGeocode(settled, signal),
    staleTime: Infinity,
  });
  const areaLabel =
    address.data?.address ?? `${area.lat.toFixed(4)}, ${area.lng.toFixed(4)}`;

  const updateHistory = useCallback((next: SavedArea[]) => {
    setHistory(next);
    storeAreas(next);
  }, []);

  useEffect(() => setHistory(loadAreas()), []);

  useEffect(() => {
    if (!touched.current || address.isPending) return;
    const timer = setTimeout(() => {
      const label =
        address.data?.address ??
        `${settled.lat.toFixed(4)}, ${settled.lng.toFixed(4)}`;
      updateHistory(addArea(loadAreas(), settled, label, Date.now()));
    }, HISTORY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settled, address.isPending, address.data, updateHistory]);

  useEffect(() => {
    const measure = () => {
      setWide(window.innerWidth >= WIDE_PX);
      if (window.innerWidth >= 768) return setBottomInset(0);
      setBottomInset(snap === "collapsed" ? 160 : window.innerHeight * 0.5);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [snap]);

  const moveTo = useCallback((next: Partial<Area>, fit: boolean) => {
    touched.current = true;
    setSelected(null);
    setNotice(null);
    setResults([]); // gợi ý cũ thuộc vùng cũ
    setArea((current) => ({ ...current, ...next }));
    if (fit) setFitKey((k) => k + 1);
  }, []);

  const pin = useCallback(
    ({ lat, lng }: LatLng) => {
      setPlacing(false);
      moveTo({ lat, lng }, false);
    },
    [moveTo],
  );

  const locate = useCallback(
    (silent: boolean) => {
      if (!navigator.geolocation) {
        if (!silent) setNotice("Trình duyệt không hỗ trợ định vị.");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const here = { lat: coords.latitude, lng: coords.longitude };
          if (!silent) return moveTo(here, true);
          // Lúc mở app: không ghi đè vùng người dùng đã chọn, và không đưa GPS vào lịch sử.
          if (touched.current) return;
          setArea((current) => ({ ...current, ...here }));
          setFitKey((k) => k + 1);
        },
        () => {
          if (!silent)
            setNotice(
              "Không lấy được vị trí. Hãy cho phép định vị hoặc tự ghim.",
            );
        },
        { enableHighAccuracy: true, timeout: 10_000 },
      );
    },
    [moveTo],
  );

  useEffect(() => locate(true), [locate]);

  const suggestions = useMemo(() => toSuggestions(results), [results]);
  const assistant = tab === "chat";

  const showResults = useCallback((next: RankedResult[]) => {
    setResults(next);
    setSelected(null);
    setPanelOpen(true);
    if (next.some((r) => r.matches.length)) setSnap("half"); // để lộ bản đồ trên điện thoại
  }, []);

  const pick = (place: Place) => {
    setSelected(place);
    setPanelOpen(true);
    setSnap("half");
  };

  const select = (id: string) => {
    if (assistant) {
      const suggested = suggestions.find((s) => s.match.place.id === id);
      if (suggested) pick(suggested.match.place);
      return;
    }
    setSelected(places.find((p) => p.id === id) ?? null);
    setSnap("half");
  };

  const toggle = (category: Category) => {
    setSelected(null);
    setCategories((list) =>
      list.includes(category)
        ? list.filter((c) => c !== category)
        : [...list, category],
    );
  };

  // Quán chọn từ ô tìm kiếm có thể nằm ngoài vùng hiện tại, nên vẫn phải có trong danh sách.
  const shown =
    selected && !places.some((p) => p.id === selected.id)
      ? [selected, ...places]
      : places;
  const total = result.data?.total ?? 0;
  const panel = assistant && wide && panelOpen && suggestions.length > 0;
  const few =
    result.isSuccess && !result.isPlaceholderData && total < FEW_PLACES;

  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <div className="absolute inset-0 md:left-[400px]">
        <MapView
          area={area}
          // Ở tab trợ lý, bản đồ chỉ hiện quán được gợi ý.
          places={assistant ? NONE : shown}
          pins={assistant ? suggestions : NONE}
          rightInset={panel ? PANEL_WIDTH : 0}
          selected={selected}
          fitKey={fitKey}
          bottomInset={bottomInset}
          placing={placing}
          onPin={pin}
          onSelect={select}
        />
      </div>

      {panel && (
        <div className="absolute top-3 right-3 bottom-8 z-10" style={{ width: PANEL_WIDTH }}>
          <SuggestionPanel
            results={results}
            suggestions={suggestions}
            selectedId={selected?.id ?? null}
            onSelect={pick}
            onClose={() => setPanelOpen(false)}
          />
        </div>
      )}
      {assistant && wide && !panelOpen && suggestions.length > 0 && (
        <div className="absolute top-3 right-3 z-10">
          <MapButton onClick={() => setPanelOpen(true)}>Hiện danh sách gợi ý</MapButton>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col md:right-auto md:w-[400px] md:border-r md:border-neutral-200 md:bg-white">
        <div className="pointer-events-auto relative z-20 space-y-2 p-3 pb-0">
          <SearchBar
            area={area}
            areaLabel={areaLabel}
            history={history}
            onHistoryChange={updateHistory}
            onOpenArea={(a) =>
              moveTo({ lat: a.lat, lng: a.lng, radius: a.radius }, true)
            }
            onGoTo={(at) => moveTo(at, true)}
            onPickPlace={(p) => {
              setSelected(p);
              setSnap("half");
            }}
          />
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-2">
            {(Object.keys(CATEGORIES) as Category[]).map((c) => (
              <Chip
                key={c}
                active={categories.includes(c)}
                onClick={() => toggle(c)}
              >
                {CATEGORIES[c].label}
              </Chip>
            ))}
            <Chip
              active={openNow}
              onClick={() => {
                setSelected(null);
                setOpenNow((v) => !v);
              }}
            >
              Đang mở
            </Chip>
          </div>
        </div>

        {/* Điện thoại: khoảng trống cho bản đồ, ngăn kéo nằm bên dưới. */}
        <div className="relative flex min-h-0 flex-1 flex-col justify-end md:static">
          <div
            className={`pointer-events-auto flex flex-col items-end gap-2 self-end p-3 md:absolute md:right-auto md:bottom-6 md:left-[412px] md:items-start md:self-auto ${snap === "full" ? "hidden md:flex" : ""}`}
          >
            <MapButton onClick={() => locate(false)}>Vị trí của tôi</MapButton>
            <MapButton
              active={placing}
              onClick={() => {
                setPlacing((v) => !v);
                setSnap("collapsed");
              }}
            >
              {placing ? "Chạm bản đồ để ghim" : "Ghim"}
            </MapButton>
          </div>

          <BottomSheet
            snap={snap}
            onSnap={setSnap}
            header={
              <>
                <div
                  className="mb-2 flex gap-1 rounded-full bg-neutral-100 p-1"
                  role="tablist"
                >
                  {(
                    [
                      ["list", "Danh sách"],
                      ["chat", "Trợ lý"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      role="tab"
                      aria-selected={tab === key}
                      onClick={() => {
                        setTab(key);
                        setSelected(null);
                        setSnap(key === "chat" ? "full" : "half");
                      }}
                      className={`flex-1 rounded-full py-1 text-sm font-medium ${tab === key ? "bg-white shadow" : "text-neutral-500"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className={tab === "list" ? "" : "hidden"}>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={MIN_RADIUS}
                      max={MAX_RADIUS}
                      step={100}
                      value={area.radius}
                      onChange={(e) =>
                        moveTo({ radius: Number(e.target.value) }, false)
                      }
                      onPointerUp={() => setFitKey((k) => k + 1)}
                      onKeyUp={() => setFitKey((k) => k + 1)}
                      aria-label="Bán kính tìm kiếm"
                      className="min-w-0 flex-1 accent-orange-600"
                    />
                    <output className="w-14 text-right text-sm font-medium">
                      {formatDistance(area.radius)}
                    </output>
                  </div>
                  <div className="no-scrollbar mt-1 flex gap-1.5 overflow-x-auto">
                    {QUICK_RADII.map((r) => (
                      <Chip
                        key={r}
                        active={area.radius === r}
                        onClick={() => moveTo({ radius: r }, true)}
                      >
                        {formatDistance(r)}
                      </Chip>
                    ))}
                  </div>
                </div>
              </>
            }
          >
            {/* Luôn gắn sẵn để không mất cuộc trò chuyện khi đổi tab. */}
            <div className={tab === "chat" ? "h-full" : "hidden"}>
              <ChatPanel
                area={area}
                selectedId={selected?.id ?? null}
                onPick={pick}
                onResults={showResults}
              />
            </div>
            <div className={tab === "list" ? "" : "hidden"}>
              {notice && (
                <p className="bg-amber-50 px-4 py-2 text-sm text-amber-900">
                  {notice}
                </p>
              )}
              {result.isError ? (
                <div className="px-4 py-3 text-sm text-red-700">
                  Không tải được danh sách quán.{" "}
                  <button
                    className="underline"
                    onClick={() => result.refetch()}
                  >
                    Thử lại
                  </button>
                </div>
              ) : result.isPending ? (
                <p className="px-4 py-3 text-sm text-neutral-500">Đang tìm…</p>
              ) : (
                <>
                  <Trending
                    area={settled}
                    onPick={(p) => {
                      setSelected(p);
                      setSnap("half");
                    }}
                  />
                  <p
                    className="px-4 py-2 text-xs text-neutral-500"
                    aria-live="polite"
                  >
                    {total} địa điểm trong vùng
                    {total > places.length &&
                      `, hiện ${places.length} nơi gần nhất`}
                    {openNow &&
                      result.data.unknown_hours > 0 &&
                      `. ${result.data.unknown_hours} nơi bị ẩn vì chưa rõ giờ mở cửa`}
                  </p>
                  {few && (
                    <div className="mx-4 mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Vùng này có ít kết quả.{" "}
                      {area.radius < MAX_RADIUS && (
                        <button
                          className="font-medium underline"
                          onClick={() =>
                            moveTo(
                              { radius: Math.min(area.radius * 2, MAX_RADIUS) },
                              true,
                            )
                          }
                        >
                          Mở rộng bán kính
                        </button>
                      )}
                    </div>
                  )}
                  <PlaceList
                    places={shown}
                    selectedId={selected?.id ?? null}
                    onSelect={select}
                  />
                  <SubmitLink />
                  <p className="px-4 py-4 text-center text-xs text-neutral-400">
                    Dữ liệu địa điểm ©{" "}
                    <a
                      className="underline"
                      href="https://www.openstreetmap.org/copyright"
                      target="_blank"
                      rel="noreferrer"
                    >
                      những người đóng góp OpenStreetMap
                    </a>{" "}
                    (ODbL)
                  </p>
                </>
              )}
            </div>
          </BottomSheet>
        </div>
      </div>
    </main>
  );
}

type ButtonProps = {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
};

function Chip({ active, onClick, children }: ButtonProps) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full border px-3 py-1 text-sm shadow-sm ${
        active
          ? "border-orange-600 bg-orange-600 text-white"
          : "border-neutral-200 bg-white text-neutral-800"
      }`}
    >
      {children}
    </button>
  );
}

function MapButton({ active, onClick, children }: ButtonProps) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-4 py-2 whitespace-nowrap text-sm font-medium shadow-lg ${
        active ? "bg-orange-600 text-white" : "bg-white text-neutral-800"
      }`}
    >
      {children}
    </button>
  );
}
