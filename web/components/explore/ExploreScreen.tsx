"use client";

import { ChevronDown, LocateFixed, MapPin, Moon, Navigation, Search, Sun, X } from "lucide-react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { getTags, searchPlaces } from "@/lib/api";
import { getChatStatus, searchCriteria, type RankedResult } from "@/lib/chatApi";
import { emptyCriteria, type Criteria } from "@/lib/criteria";
import { distanceBetween, type LatLng } from "@/lib/distance";
import { browseRows, circleOf, criteriaLines, fromMe, matchRows, queryKind, type Area, type Kind } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import { getSuggestions, record, useDevice } from "@/lib/me";
import { wishes } from "@/lib/wishes";
import { AreaDialog, type Point } from "./AreaDialog";
import { AskBar, NeedStep, Reasoning } from "./Ask";
import { ChatDrawer } from "./ChatDrawer";
import { DirectionsPanel } from "./DirectionsPanel";
import { GuPanel } from "./GuPanel";
import { HomePanel } from "./HomePanel";
import { KINDS } from "./kinds";
import { PinGuide } from "./PinGuide";
import { PlaceDetailView, PlaceRows } from "./Places";
import { Preference, useProfile } from "./Preference";
import { Sheet, sheetHeight, type Snap } from "./Sheet";
import { TabBar, TAB_HEIGHT } from "./TabBar";
import { Ticket, TicketSummary, type Line } from "./Ticket";
import { useAssistant } from "./useAssistant";
import { useDirections } from "./useDirections";
import { useLocation } from "./useLocation";
import { useTheme } from "./useTheme";

const ExploreMap = dynamic(() => import("./ExploreMap"), { ssr: false });

const HOME: Area = { type: "district", name: "Cầu Giấy" };
const LIST_WIDTH = 400;
const DETAIL_WIDTH = 380;
const NEAR_RADIUS = 1500;
/** Vòng khoanh địa danh lúc mời ghim (mét). */
const AROUND_PLACE = 700;

/** Địa danh trợ lý nhận ra, đang chờ người dùng ghim và chọn bán kính. */
type Guide = { label: string; centre: LatLng; radius: number; need: string; pinned: boolean };
/** Xa hơn mức này (mét) thì "quanh bạn" nằm ngoài vùng có dữ liệu. */
const COVERED_M = 30_000;

const aroundMe = (at: LatLng): Area => ({ type: "point", from: "me", label: "Quanh vị trí của bạn", at, radius: NEAR_RADIUS });

export function ExploreScreen() {
  const [area, setArea] = useState<Area>(HOME);
  /** false là màn đầu: chưa tìm gì nên chưa bày danh sách. */
  const [exploring, setExploring] = useState(false);
  /** Người dùng bảo cho xem hết, dù chưa nói nhu cầu. */
  const [listing, setListing] = useState(false);
  /** Gợi ý hiện tại do trợ lý đưa ra (lời giải thích của nó mới còn đúng). */
  const [fromChat, setFromChat] = useState(false);
  const [focus, setFocus] = useState<LatLng | null>(null);
  const [homeHeight, setHomeHeight] = useState(300);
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
  const { me, request } = useLocation();
  const directions = useDirections({ me, request });
  const { trip } = directions;
  const [chatOpen, setChatOpen] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [guide, setGuide] = useState<Guide | null>(null);
  /** Câu người dùng nói trước khi ghim, đưa sẵn vào bước "muốn tìm gì". */
  const [said, setSaid] = useState<string | null>(null);
  const [gu, setGu] = useState(false);
  const { dark, flip } = useTheme();
  const device = useDevice();
  const queries = useQueryClient();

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
    enabled: exploring,
  });

  const found = useMemo(
    () =>
      picks
        ? matchRows(picks.flatMap((r) => r.matches), area, tags.data)
        : browseRows(browse.data?.places ?? [], area, tags.data),
    [picks, browse.data, area, tags.data],
  );
  const profile = useProfile();
  const suggestions = useQuery({
    queryKey: ["me", "suggest", device, circle.lat, circle.lng, circle.radius],
    queryFn: () => getSuggestions(device!, circle),
    enabled: gu && !!device,
  });
  const guRows = useMemo(() => fromMe(matchRows(device ? (suggestions.data?.matches ?? []) : [], area, tags.data), me), [device, suggestions.data, area, tags.data, me]);
  const savedRows = useMemo(() => fromMe(browseRows(device ? (profile.data?.saved ?? []) : [], area, tags.data), me), [device, profile.data, area, tags.data, me]);
  const rows = useMemo(
    () => (gu ? [...guRows, ...savedRows.filter((s) => !guRows.some((g) => g.id === s.id))] : exploring ? fromMe(found, me) : []),
    [gu, guRows, savedRows, exploring, found, me],
  );
  const home = !exploring && !gu && !guide;
  // Quán ăn, cafe thì hỏi nhu cầu trước khi bày quán. Trạm xăng, hiệu thuốc chỉ cần gần nên hiện luôn.
  const wantsAdvice = !kinds.length || kinds.some((k) => k === "restaurant" || k === "cafe");
  const needStep = exploring && !gu && !guide && !picks && !listing && !query.trim() && wantsAdvice;
  const tripRow = trip?.row;
  const mapRows = useMemo(() => {
    if (tripRow) return [tripRow];
    if (needStep || guide) return [];
    if (!gu) return rows;
    // Tab gu: ghim là quán gợi ý; quán đã lưu chỉ hiện khi đang chọn nó.
    const chosen = rows.find((r) => r.id === selectedId && !guRows.some((g) => g.id === r.id));
    return chosen ? [...guRows, chosen] : guRows;
  }, [tripRow, needStep, guide, gu, rows, guRows, selectedId]);
  const nearMe = me && distanceBetween(me, circleOf(HOME)) < COVERED_M ? me : null;
  const state = picks || browse.data ? "ready" : browse.isError ? "error" : "loading";
  const total = picks ? rows.length : (browse.data?.total ?? 0);
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const wide = (size?.w ?? 0) >= 768;

  // Phóng lại khi vùng, kết quả, tuyến đường hay cỡ màn hình đổi.
  const refit = () => setFitKey((k) => k + 1);
  useEffect(() => {
    const timer = setTimeout(refit, 50);
    return () => clearTimeout(timer);
  }, [circle.lat, circle.lng, circle.radius, picks, browse.data, wide, home, needStep, gu, guRows.length, guide?.pinned, homeHeight, home && !!me, trip?.fit, snap === "full" ? "half" : snap]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || areaOpen || chatOpen) return;
      if (placing && !guide) setPlacing(false);
      else if (trip) directions.stop();
      else setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [areaOpen, chatOpen, placing, guide, trip, directions]);

  const criteria = picks?.[picks.length - 1]?.criteria ?? null;
  const search = query.trim();
  const filtering = area.type === "point" || kinds.length > 0 || search !== "" || picks !== null;
  // Thu gọn vẫn phải thấy số kết quả và quán đầu tiên (hoặc nút gỡ lọc).
  const peek = 64 + (rows.length ? 188 : 248) + (filtering ? 52 : 0) + (rows[0]?.matched.length || rows[0]?.missed.length ? 48 : 0);

  const detailOpen = !!selected && !trip;
  // Thanh đáy của điện thoại nhường chỗ khi đang chỉ đường hoặc đang ghim.
  const nav = wide || trip || guide ? 0 : TAB_HEIGHT;
  const lowerSnap = snap === "full" ? "half" : snap;
  const padding = !size
    ? { top: 150, bottom: 200, left: 60, right: 60 }
    : wide
      ? { top: 90, bottom: 60, left: LIST_WIDTH + 100, right: (detailOpen && size.w >= 1100 ? DETAIL_WIDTH : 0) + 110 }
      : guide
        ? { top: 100, bottom: homeHeight + 20, left: 40, right: 40 }
        : home
          ? { top: 130, bottom: homeHeight + nav + 70, left: 52, right: 52 }
          : { top: trip ? 165 : gu ? 120 : 190, bottom: sheetHeight(lowerSnap, size.h - nav, peek) + nav + (trip ? 24 : 70), left: 52, right: 52 };

  const measureHome = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(() => setHomeHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const assistant = useAssistant({
    circle,
    criteria,
    pinned: area.type === "point" ? (area.pinned ?? null) : null,
    onPin: ({ label, lat, lng, radius_m }, need) => {
      directions.stop();
      setChatOpen(false);
      setGu(false);
      setExploring(false);
      setPicks(null);
      setKinds([]);
      setQuery("");
      setSelectedId(null);
      setError(null);
      setArea({ type: "point", from: "name", label, at: { lat, lng }, radius: AROUND_PLACE });
      setGuide({ label, centre: { lat, lng }, radius: radius_m, need, pinned: false });
      setPlacing(true);
    },
    onResults: (results) => {
      directions.stop();
      setGu(false);
      setGuide(null);
      setExploring(true);
      setFromChat(true);
      setPicks(results);
      setKinds([]);
      setQuery("");
      setSelectedId(null);
    },
  });

  const moveTo = (next: Area) => {
    directions.stop();
    setGuide(null);
    setSaid(null);
    setExploring(true);
    setListing(false);
    setArea(next);
    setPicks(null);
    setSelectedId(null);
  };

  const refine = async (next: Criteria) => {
    setPickError(null);
    setSelectedId(null);
    try {
      const result = await searchCriteria(circle, next);
      setFromChat(false);
      setPicks([result]);
    } catch {
      setPickError("Chưa lọc lại được. Bạn thử lần nữa nhé.");
    }
  };

  const select = (id: string) => {
    if (trip) return;
    setSelectedId(id);
    if (!wide) setSnap("half");
    // Mở xem là tín hiệu gu yếu; lỡ không gửi được cũng không chặn người dùng.
    record(id, "view").catch(() => {});
  };

  /** Người dùng đã chạm đúng chỗ quanh địa danh: sang bước chọn bán kính. */
  const pinAt = (at: LatLng, current: Guide) => {
    setPlacing(false);
    setError(null);
    setGuide({ ...current, pinned: true });
    setArea({ type: "point", from: "pin", label: `Ghim ở ${current.label}`, at, radius: current.radius, pinned: current.label });
  };

  const resize = (radius: number) => {
    setGuide((g) => g && { ...g, radius });
    setArea((a) => (a.type === "point" ? { ...a, radius } : a));
  };

  const confirmPin = () => {
    if (!guide) return;
    const { category } = wishes(guide.need, tags.data);
    setSaid(guide.need);
    setKinds(category ? [category] : []);
    setListing(false);
    setGuide(null);
    setExploring(true);
    setSnap("full");
  };

  /** Bỏ qua trợ lý: câu gõ có tiêu chí nhận ra được thì xếp hạng theo đó, không thì bày danh sách. */
  const searchSelf = (text: string) => {
    const { category, preferred } = wishes(text, tags.data);
    setSaid(null);
    if (category) setKinds([category]);
    setListing(true);
    if (!wide) setSnap("half");
    if (category && preferred.length) void refine({ ...emptyCriteria(category), preferred });
  };

  const explore = () => {
    setGu(false);
    setSelectedId(null);
  };

  const showGu = () => {
    directions.stop();
    setGuide(null);
    setPlacing(false);
    setSelectedId(null);
    // Từ màn đầu thì gợi ý quanh chỗ bạn đứng nếu đã biết.
    if (home && nearMe) setArea(aroundMe(nearMe));
    setGu(true);
    if (!wide) setSnap("half");
    void queries.invalidateQueries({ queryKey: ["me"] });
  };

  const choosePoint = (next: Point) => {
    if (guide) return pinAt(next.at, guide);
    setPoint(next);
    setPlacing(false);
    setAreaOpen(true);
  };

  const pinMe = async () => {
    if (!guide) return;
    setError(null);
    setLocating(true);
    try {
      pinAt(await request(), guide);
    } catch (failed) {
      setError(`${(failed as Error).message} Bạn chạm lên bản đồ để ghim nhé.`);
    } finally {
      setLocating(false);
    }
  };

  const locate = async () => {
    setError(null);
    setLocating(true);
    try {
      const at = await request();
      choosePoint({ from: "me", label: "Quanh vị trí của bạn", at });
    } catch (failed) {
      setError(`${(failed as Error).message} Bạn cũng có thể ghim một điểm.`);
      setAreaOpen(true);
    } finally {
      setLocating(false);
    }
  };

  const reset = () => {
    moveTo(HOME);
    setExploring(false);
    setPlacing(false);
    setGu(false);
    setKinds([]);
    setQuery("");
    setSnap("peek");
  };

  const pickKind = (kind: Kind) => {
    setGu(false);
    moveTo(nearMe ? aroundMe(nearMe) : area);
    setKinds([kind]);
    // Quán ăn, cafe: mở nửa để thấy ô hỏi. Loại khác: thu gọn để thấy bản đồ.
    setSnap(kind === "restaurant" || kind === "cafe" ? "half" : "peek");
  };

  const openChat = () => {
    // Từ màn đầu, trợ lý tìm quanh chỗ bạn đứng nếu đã biết.
    if (home && nearMe) setArea(aroundMe(nearMe));
    setChatOpen(true);
  };

  const openAreaDialog = () => {
    setPoint(null);
    setError(null);
    setAreaOpen(true);
  };

  /** Câu người dùng gõ hoặc chọn ở bước hỏi được gửi luôn cho trợ lý. */
  const ask = (text: string) => {
    openChat();
    if (status.data?.enabled) assistant.send(text);
  };

  const showDirections = (row: (typeof rows)[number]) => {
    record(row.id, "directions").catch(() => {});
    directions.go(row);
    setFocus(null);
    if (!wide) setSnap("half");
  };

  const fallbackStart =
    area.type === "point" && area.from !== "me"
      ? { label: area.from === "pin" ? "điểm đã ghim" : area.label, at: area.at, live: false }
      : { label: area.type === "district" ? `giữa ${area.name}` : "tâm vùng đang tìm", at: circle, live: false };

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
  const lastReply = [...assistant.messages].reverse().find((m) => m.from === "bot")?.text ?? null;

  const header = (
    <div className="space-y-2 px-4 pb-2">
      {filtering && (compact ? <TicketSummary lines={lines} onOpen={() => setSnap(lines.length > 3 ? "full" : "half")} /> : <Ticket lines={lines} onClear={reset} />)}
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-heading text-xl font-bold" aria-live="polite">
          {state === "ready" ? `${total} ${picks ? "gợi ý" : "địa điểm"}` : "Địa điểm"}{" "}
          {area.type === "district" ? `ở ${area.name}` : area.from === "me" ? "quanh bạn" : area.from === "pin" ? "quanh ghim" : `quanh ${area.label}`}
        </h1>
        <Button variant="ghost" className="-mr-2 size-11 shrink-0" onClick={reset} aria-label="Về màn tìm kiếm">
          <X className="size-5" />
        </Button>
      </div>
      {pickError && (
        <p role="alert" className="text-sm text-destructive">
          {pickError}
        </p>
      )}
      {picks && (wide || snap !== "peek") && (
        <Reasoning
          results={picks}
          said={fromChat && !assistant.busy ? lastReply : null}
          onAll={() => {
            setPicks(null);
            setListing(true);
          }}
        />
      )}
      {!picks && !compact && (
        <p className="text-sm text-pretty text-muted-foreground">
          Đây là danh sách chung, chưa theo nhu cầu của bạn. Thứ tự: điểm đánh giá trong app, rồi số nguồn nhắc tới, rồi độ gần. Biển có +N là còn N quán sát đó.
          {total > rows.length && ` Đang xếp trong ${rows.length} quán gần tâm nhất.`}
        </p>
      )}
    </div>
  );

  const list = (
    <PlaceRows rows={rows} state={state} selectedId={selectedId} numbered={picks !== null} onSelect={select} onReset={reset} onRetry={() => browse.refetch()} />
  );

  const detail = (back: boolean) =>
    selected && (
      <PlaceDetailView
        key={selected.id}
        row={selected}
        back={back}
        catalog={tags.data}
        locate={request}
        onDirections={() => showDirections(selected)}
        onClose={() => setSelectedId(null)}
      />
    );

  const need = (
    <div className="space-y-3 px-4 pb-4">
      {filtering && (compact ? <TicketSummary lines={lines} onOpen={() => setSnap("full")} /> : <Ticket lines={lines} onClear={reset} />)}
      <NeedStep
        kinds={kinds}
        where={area.type === "district" ? `ở ${area.name}` : area.from === "me" ? "quanh bạn" : area.from === "pin" ? "quanh ghim" : `quanh ${area.label}`}
        key={said ?? ""}
        said={said}
        onSelf={searchSelf}
        count={browse.data?.total ?? null}
        failed={browse.isError}
        enabled={status.isPending ? null : (status.data?.enabled ?? false)}
        onAsk={(text) => {
          setSaid(null);
          ask(text);
        }}
        onAll={() => {
          setListing(true);
          if (!wide) setSnap("half");
        }}
        onRetry={() => browse.refetch()}
        onClose={reset}
      />
    </div>
  );

  const askBar = <AskBar followUp={assistant.messages.length > 1} onClick={openChat} onGu={showGu} />;
  // Điện thoại đang xem một quán: ba việc chính nằm sẵn dưới ngón cái.
  const actions = !wide && selected && !trip && (
    <div className="px-3 py-2">
      <Preference key={selected.id} id={selected.id}>
        <Button className="enamel h-12 flex-1 gap-1.5 px-2 text-base font-semibold" onClick={() => showDirections(selected)}>
          <Navigation aria-hidden className="size-5" /> Chỉ đường
        </Button>
      </Preference>
    </div>
  );

  const guPanel = (
    <GuPanel
      profile={profile}
      suggestions={suggestions}
      rows={guRows}
      saved={savedRows}
      where={area.type === "district" ? `ở ${area.name}` : area.from === "me" ? "quanh bạn" : "quanh đây"}
      selectedId={selectedId}
      onSelect={select}
      onExplore={() => (exploring ? explore() : reset())}
    />
  );

  const pinGuide = guide && (
    <PinGuide
      label={guide.label}
      pinned={guide.pinned}
      radius={guide.radius}
      locating={locating}
      error={error}
      onCentre={() => pinAt(guide.centre, guide)}
      onMe={pinMe}
      onRadius={resize}
      onRepin={() => {
        setGuide({ ...guide, pinned: false });
        setPlacing(true);
      }}
      onConfirm={confirmPin}
      onCancel={reset}
    />
  );

  const way = (
    <DirectionsPanel
      directions={directions}
      fallback={fallbackStart}
      onStep={(at) => {
        setFocus(at);
        if (!wide) setSnap("half");
      }}
      onClose={directions.stop}
    />
  );

  const homePanel = (
    <HomePanel
      where={nearMe ? "quanh bạn" : `ở ${HOME.type === "district" ? HOME.name : areaTitle}`}
      locating={locating}
      onKind={pickKind}
      onNearMe={locate}
      onArea={openAreaDialog}
      onChat={openChat}
      onGu={showGu}
    />
  );

  return (
    <main data-bare={home || !!trip || !!guide || gu || undefined} className="explore relative h-dvh w-full overflow-hidden bg-background text-foreground">
      <div className="absolute inset-0 isolate">
        {dark !== null && (
          <ExploreMap
            rows={mapRows}
            home={home}
            numbered={(gu || picks !== null) && !trip}
            route={trip?.route?.points ?? null}
            focus={focus}
            area={area}
            selectedId={selected?.id ?? null}
            dark={dark}
            placing={placing}
            padding={padding}
            fitKey={fitKey}
            me={me}
            pending={areaOpen ? (point?.at ?? null) : null}
            fitRows={gu ? guRows.length > 0 : exploring && (picks !== null || typed !== "")}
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
              directions.stop();
              setSelectedId(null);
              setPicks(null);
              setGu(false);
              setGuide(null);
              setPlacing(false);
              setExploring(true);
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
            onClick={openAreaDialog}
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
        {exploring && !trip && !gu && !guide && (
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
        )}
      </div>

      {placing && !guide && (
        <div role="status" className="fixed inset-x-3 top-36 z-30 mx-auto flex max-w-sm items-center justify-between gap-2 rounded-lg bg-sign py-1 pr-1 pl-3 text-sm font-semibold text-sign-foreground shadow-lg">
          Chạm vào bản đồ để ghim
          <Button variant="ghost" className="h-11 px-3" onClick={() => setPlacing(false)}>
            Thôi
          </Button>
        </div>
      )}

      {/* Nút bản đồ: điện thoại là một hàng ngay trên sheet để không che ghim; máy tính ở góc phải. */}
      {(wide || (!guide && (!selected || trip) && (home || snap !== "full"))) && size && (
        <div
          className={`pointer-events-none fixed z-20 flex gap-2 transition-[bottom,right] duration-180 *:pointer-events-auto ${
            wide ? "flex-col items-end" : "inset-x-3 items-center justify-end"
          }`}
          style={
            wide
              ? { bottom: 24, right: detailOpen && size.w >= 1100 ? DETAIL_WIDTH + 24 : 16 }
              : { bottom: (home ? homeHeight : sheetHeight(snap, size.h - nav, peek)) + nav + 10 }
          }
        >
          <MapButton label={dark ? "Chuyển giao diện sáng" : "Chuyển giao diện tối"} onClick={flip}>
            {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </MapButton>
          {!trip && !guide && (
            <MapButton label="Ghim một điểm" onClick={() => setPlacing((p) => !p)} pressed={placing}>
              <MapPin className="size-5" />
            </MapButton>
          )}
          <MapButton
            label={trip ? "Về chỗ tôi đang đứng" : "Dùng vị trí của tôi"}
            onClick={trip ? () => void request().then((at) => setFocus({ ...at }), () => {}) : locate}
          >
            <LocateFixed className="size-5" />
          </MapButton>
        </div>
      )}

      {size &&
        (wide ? (
          <>
            {home || guide ? (
              <section aria-label={guide ? "Ghim vị trí" : "Bắt đầu tìm"} className="fixed top-[76px] left-3 z-20 max-h-[calc(100dvh-88px)] overflow-y-auto rounded-[14px] bg-card shadow-xl" style={{ width: LIST_WIDTH - 24 }}>
                {pinGuide || homePanel}
              </section>
            ) : (
              <section
                aria-label={trip ? "Chỉ đường" : gu ? "Gu của bạn" : "Danh sách địa điểm"}
                className={`fixed bottom-3 left-3 z-20 flex flex-col overflow-hidden rounded-[14px] bg-card shadow-xl ${trip || gu ? "top-[76px]" : "top-36"}`}
                style={{ width: LIST_WIDTH - 24 }}
              >
                <div className="min-h-0 flex-1 overflow-y-auto pt-3">
                  {trip ? (
                    way
                  ) : gu ? (
                    <>
                      <Button variant="ghost" className="mx-2 mb-1 h-11 underline" onClick={explore}>
                        Về khám phá
                      </Button>
                      {guPanel}
                    </>
                  ) : needStep ? (
                    need
                  ) : (
                    <>
                      <div className="border-b border-border">{header}</div>
                      {list}
                    </>
                  )}
                </div>
                {!trip && !needStep && <div className="border-t border-border">{askBar}</div>}
              </section>
            )}
            {detailOpen && (
              <aside aria-label="Chi tiết quán" className="fixed top-3 right-3 bottom-3 z-40 overflow-y-auto rounded-[14px] bg-card pt-3 shadow-xl" style={{ width: DETAIL_WIDTH }}>
                {detail(false)}
              </aside>
            )}
          </>
        ) : home || guide ? (
          <section
            key={guide ? "guide" : "home"}
            ref={measureHome}
            aria-label={guide ? "Ghim vị trí" : "Bắt đầu tìm"}
            className="fixed inset-x-0 z-20 rounded-t-[14px] bg-card shadow-[0_-6px_24px_rgb(8_16_36/0.25)]"
            style={{ bottom: nav ? `calc(${nav}px + env(safe-area-inset-bottom))` : 0 }}
          >
            <div className={nav ? "" : "pb-[env(safe-area-inset-bottom)]"}>{pinGuide || homePanel}</div>
          </section>
        ) : (
          <Sheet snap={snap} viewport={size.h} peek={peek} bottom={nav} onSnap={setSnap} footer={actions}>
            {trip ? (
              way
            ) : selected ? (
              detail(true)
            ) : gu ? (
              guPanel
            ) : needStep ? (
              need
            ) : (
              <>
                {header}
                {list}
              </>
            )}
          </Sheet>
        ))}

      {size && !wide && nav > 0 && <TabBar tab={gu ? "gu" : "explore"} onExplore={explore} onGu={showGu} onChat={openChat} />}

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
          setSnap("half");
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
          const food = !chosen.length || chosen.some((k) => k === "restaurant" || k === "cafe");
          setSnap(food ? "half" : "peek");
        }}
      />
      <ChatDrawer
        open={chatOpen}
        side={wide}
        enabled={status.isPending ? null : (status.data?.enabled ?? false)}
        assistant={assistant}
        picks={picks ? rows : []}
        onPlace={(id) => {
          setChatOpen(false);
          select(id);
        }}
        onOpenChange={(open) => {
          setChatOpen(open);
          if (!open && picks && !wide) setSnap("half");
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
