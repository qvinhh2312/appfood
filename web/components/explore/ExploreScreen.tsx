"use client";

import { ChevronDown, LocateFixed, MapPin, Moon, Plus, Search, Sun, Trophy, UsersRound, X } from "lucide-react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { INVITE_KEY } from "@/lib/reviews";
import { refreshAccount, useAbout, useAccount, type SavedSearch } from "@/lib/account";
import { getPlace, getTags, searchPlaces, searchText, type SearchResult, type TextSearchResult } from "@/lib/api";
import { getChatStatus, searchCriteria, type RankedResult, type TopAsk } from "@/lib/chatApi";
import { emptyCriteria, type Criteria } from "@/lib/criteria";
import { distanceBetween, type LatLng } from "@/lib/distance";
import { DISTRICTS, bestRows, browseRows, searchRows, centreName, circleOf, criteriaLines, friendRows, measuredFrom, isService, keptRows, matchRows, otherRows, queryKind, topRows, withHonours, type Area, type Kind } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import { readIntent, wantsNewPlace, type ServiceKind } from "@/lib/intent";
import { viewList, type ListRef } from "@/lib/lists";
import { useOnline } from "@/lib/install";
import { record, taste, useDevice } from "@/lib/me";
import { followedPlaces } from "@/lib/people";
import { examplesFor } from "@/lib/prompts";
import { SERVICE_NAMES, startRadius } from "@/lib/services";
import { askedScope, CITY, getBest, getTop, GROUPS, hit, scopeArea, type Group, type Period, type Scope } from "@/lib/top";
import { halfTyped, logTouch, showing } from "@/lib/searchLog";
import { wishes } from "@/lib/wishes";
import { AccountDialog, type Section } from "./AccountDialog";
import { AreaDialog, type Point } from "./AreaDialog";
import { isPlain, NeedStep, Reasoning } from "./Ask";
import type { CardActions } from "./Cards";
import { CHAT_LOW, chatWidth, ChatDrawer } from "./ChatDrawer";
import { DirectionsPanel } from "./DirectionsPanel";
import { GuPanel } from "./GuPanel";
import { Dock, DOCK_HEIGHT, type Tab } from "./Dock";
import { FirstAsk } from "./FirstAsk";
import { KINDS } from "./kinds";
import { ListPanel } from "./Lists";
import { PinGuide } from "./PinGuide";
import { AddPlace } from "./AddPlace";
import type { Mine } from "@/lib/suggest";
import { AskPill, FilterPills, RoundButton } from "./MapControls";
import { PeoplePanel, useProfileOf } from "./PeoplePanel";
import { PlaceActions, PlaceDetailView, PlaceRows } from "./Places";
import { ServiceBanner } from "./ServiceBanner";
import { useProfile } from "./Preference";
import { ProfileMenu } from "./ProfileMenu";
import { Sheet, sheetHeight, type Snap } from "./Sheet";
import { Ticket, TicketStrip, type Line } from "./Ticket";
import { TopPanel } from "./TopPanel";
import { useAssistant } from "./useAssistant";
import { closeDialog, useBackButton } from "./useBackButton";
import { useDirections } from "./useDirections";
import { useLocation } from "./useLocation";
import { originLabel, type Distances, type Origin } from "./Origin";
import { useTheme } from "./useTheme";

const ExploreMap = dynamic(() => import("./ExploreMap"), { ssr: false });

const HOME: Area = { type: "district", name: "Cầu Giấy" };
const LIST_WIDTH = 400;
const DETAIL_WIDTH = 380;
/** Bề ngang cột nút bản đồ cùng lề (px). */
const TOOLS = 76;
const NEAR_RADIUS = 1500;
/** Màn đầu phóng sát khoảng này (mét) để ghim đủ thưa mà đọc; lấy quán rộng hơn khung một chút. */
const HOME_FRAME = 220;
const HOME_RADIUS = 600;
const HOME_KINDS: Kind[] = ["restaurant", "cafe", "photobooth"];
/** Vòng khoanh địa danh lúc mời ghim (mét). */
const AROUND_PLACE = 700;

/** Địa danh trợ lý nhận ra, đang chờ người dùng ghim và chọn bán kính. */
type Guide = { label: string; centre: LatLng; radius: number; need: string; pinned: boolean };
/** Xa hơn mức này (mét) thì "quanh bạn" nằm ngoài vùng có dữ liệu. */
const COVERED_M = 30_000;

const aroundMe = (at: LatLng): Area => ({ type: "point", from: "me", label: "Quanh vị trí của bạn", at, radius: NEAR_RADIUS });

/** Khu gần một điểm nhất, làm chỗ xuất phát thay thế khi không dùng được vị trí. */
function nearestDistrict(at: LatLng) {
  const [name, centre] = Object.entries(DISTRICTS).sort((a, b) => distanceBetween(at, a[1]) - distanceBetween(at, b[1]))[0];
  return { label: `giữa ${name}`, at: { lat: centre.lat, lng: centre.lng } };
}

export function ExploreScreen() {
  /** null: người dùng chưa chọn vùng nào, vùng đi theo vị trí của họ. */
  const [chosenArea, setArea] = useState<Area | null>(null);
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
  /** Thêm quán mà bản đồ chưa có: hộp nhập, chỗ quán đứng, và đang chạm bản đồ để chọn chỗ. */
  const [adding, setAdding] = useState(false);
  const [addAt, setAddAt] = useState<LatLng | null>(null);
  const [addPick, setAddPick] = useState(false);
  /** Đang xem quán trùng tên trên bản đồ: hộp thêm quán ẩn đi nhưng giữ nguyên những gì đã điền. */
  const [addView, setAddView] = useState(false);
  /** Phiếu đã gửi, còn chờ duyệt, đang được sửa. */
  const [editing, setEditing] = useState<Mine | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { me, request } = useLocation();
  const nearMe = me && distanceBetween(me, circleOf(HOME)) < COVERED_M ? me : null;
  /** Vùng mặc định: quanh chỗ bạn đứng; chưa biết (hoặc ở ngoài vùng có dữ liệu) thì HOME. */
  const homeArea = useMemo(() => (nearMe ? aroundMe(nearMe) : HOME), [nearMe]);
  const area = chosenArea ?? homeArea;
  /** Vùng máy tự đặt (quanh bạn, khu mặc định): người dùng chưa chọn vùng nào. */
  const autoArea = useRef<Area | null>(null);
  const areaChosen = chosenArea !== null && chosenArea !== autoArea.current;
  const directions = useDirections({ me, request });
  const { trip } = directions;
  const [chatOpen, setChatOpen] = useState(false);
  const [chatTall, setChatTall] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [guide, setGuide] = useState<Guide | null>(null);
  /** Câu người dùng nói trước khi ghim, đưa sẵn vào bước "muốn tìm gì". */
  const [said, setSaid] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("explore");
  const gu = tab === "gu";
  const topping = tab === "top";
  const social = tab === "people";
  const inList = tab === "list";
  /** Danh sách đặt tên đang xem: của mình, hoặc mở từ link được gửi. */
  const [listRef, setListRef] = useState<ListRef | null>(null);
  /** Mở danh sách từ đâu, để "Quay lại" trả về đúng chỗ đó. */
  const listFrom = useRef<{ tab: Tab; viewing: string | null; liked: boolean }>({ tab: "explore", viewing: null, liked: false });
  /** Trong Gu đang mở mục "Đã thích". */
  const [likedOpen, setLikedOpen] = useState(false);
  /** Hồ sơ đang mở trong mục Bạn bè. */
  const [viewing, setViewing] = useState<string | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  /** null: đang ở danh sách các mục, chưa mở bảng nào. */
  const [group, setGroup] = useState<Group | null>(null);
  const [period, setPeriod] = useState<Period>("month");
  const [chosenScope, setScope] = useState<Scope>("ha_noi");
  // Bỏ ghim rồi thì "vùng đang chọn" không còn nữa.
  const scope: Scope = chosenScope === "here" && area.type !== "point" ? "ha_noi" : chosenScope;
  const { dark, flip } = useTheme();
  const device = useDevice();
  const queries = useQueryClient();
  const account = useAccount();
  const about = useAbout();
  /** Phần hồ sơ đang mở; null là đóng. */
  const [section, setSection] = useState<Section | null>(null);
  // Mở app thì hỏi lại máy chủ xem phiên còn dùng được không; hết thì tự đăng xuất.
  useQuery({ queryKey: ["account", account?.email], queryFn: refreshAccount, enabled: !!account, retry: false, staleTime: 5 * 60_000 });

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
  const reading = !!typed && !asKind;
  /** Gõ tên mà chưa chọn vùng: danh sách lấy cả thành phố, người dùng khoanh vùng sau. */
  const cityFirst = reading && !areaChosen && !picks;
  const lastTyped = useRef<{ id: string; q: string } | null>(null);
  const browse = useQuery({
    queryKey: ["explore", circle.lat, circle.lng, circle.radius, categories, asKind ? "" : typed, openOnly, reading ? device : null, reading && !areaChosen, (account ?? about)?.prefs?.personal],
    // Gõ chữ (không chỉ tên loại) thì máy chủ đọc cả vị trí, tiêu chí, giá, giờ trong câu.
    queryFn: async ({ signal }): Promise<SearchResult | TextSearchResult> => {
      if (!reading) return searchPlaces(circle, { categories, openNow: openOnly, limit: 200 }, signal);
      const last = lastTyped.current;
      const replaces = last && halfTyped(last.q, typed) ? last.id : undefined;
      const result = await searchText(circle, typed, { categories, openNow: openOnly, ...taste(), replaces, cityWide: !areaChosen }, signal);
      if (result.search_id) lastTyped.current = { id: result.search_id, q: typed };
      return result;
    },
    placeholderData: keepPreviousData,
    // Mỗi lần hỏi lại câu gõ là một lượt tìm trong số đo; quay lại thẻ trình duyệt thì không hỏi lại.
    refetchOnWindowFocus: !reading,
    enabled: exploring,
  });

  // Người dùng nói đi từ đâu thì mọi con số km tính từ đó. Chỉ nhớ trong lần mở trang này.
  const [origin, setOrigin] = useState<Origin | null>(null);
  const start = useMemo(() => {
    const at = origin ? (origin.kind === "me" ? me : origin.at) : null;
    return origin && at ? { label: originLabel(origin), at } : null;
  }, [origin, me]);
  const found = useMemo(
    () =>
      picks
        ? matchRows(picks.flatMap((r) => r.matches), area, tags.data).filter((r) => !openOnly || r.isOpen === true)
        : browse.data && "understood" in browse.data
          ? searchRows(browse.data, area, tags.data)
          : browseRows(browse.data?.places ?? [], area, tags.data),
    [picks, browse.data, area, tags.data, openOnly],
  );
  const home = !exploring && tab === "explore" && !guide && !trip;
  // Màn đầu: bản đồ có sẵn ghim quanh giữa khu, chưa bày danh sách.
  const homeAt = nearMe ?? circle;
  // Rời màn đầu thì giữ nguyên vùng đang xem, đi vài bước không làm danh sách nhảy.
  useEffect(() => {
    if (!home && !chosenArea) {
      autoArea.current = homeArea;
      setArea(homeArea);
    }
  }, [home, chosenArea, homeArea]);
  const homeFrame = { lat: homeAt.lat, lng: homeAt.lng, radius: HOME_FRAME };
  const nearby = useQuery({
    queryKey: ["explore", "home", homeAt.lat, homeAt.lng, openOnly],
    queryFn: ({ signal }) => searchPlaces({ ...homeFrame, radius: HOME_RADIUS }, { categories: HOME_KINDS, openNow: openOnly, limit: 200 }, signal),
    enabled: home,
  });
  const homeRows = useMemo(() => measuredFrom(browseRows(nearby.data?.places ?? [], area, tags.data), start), [nearby.data, area, tags.data, start]);
  const profile = useProfile();
  // Gu của bạn: đúng những quán bạn thích hoặc ghi chú, không thêm gì khác.
  const savedRows = useMemo(
    () => measuredFrom(keptRows(device && profile.data ? [...profile.data.saved, ...profile.data.noted] : [], area, tags.data), start),
    [device, profile.data, area, tags.data, start],
  );
  // Mục Bạn bè: bản đồ cho thấy quán của người đang xem, hoặc quán mới của người mình theo dõi.
  const person = useProfileOf(social ? viewing : null);
  const following = useQuery({ queryKey: ["people", "places", account?.id], queryFn: followedPlaces, enabled: social && !viewing && !!account });
  const friends = useMemo(() => {
    if (!viewing) return measuredFrom(friendRows(following.data ?? [], area, tags.data), start);
    const p = person.data;
    if (!p) return [];
    const who = { id: p.id, name: p.name };
    const touched = p.favourites.map((place) => ({ place, who }));
    return measuredFrom(friendRows(touched, area, tags.data), start);
  }, [viewing, following.data, person.data, area, tags.data, start]);
  const listView = useQuery({ queryKey: ["lists", "view", account?.id, listRef], queryFn: () => viewList(listRef!), enabled: inList && !!listRef, retry: false });
  const listRows = useMemo(() => measuredFrom(keptRows(listView.data?.places ?? [], area, tags.data), start), [listView.data, area, tags.data, start]);
  const rankArea = scopeArea(scope, area);
  const rankCircle = rankArea && circleOf(rankArea);
  const ranking = useQuery({
    queryKey: ["top", group, period, rankCircle],
    queryFn: () => getTop(group!, period, rankCircle),
    enabled: topping && group !== null,
  });
  const rankRows = useMemo(() => topRows(ranking.data?.entries ?? [], area, tags.data), [ranking.data, area, tags.data]);
  // Vinh danh theo vùng đang nhìn; màn đầu và bảng cả Hà Nội thì lấy toàn thành phố.
  const bestCircle = topping ? rankCircle : exploring ? circle : null;
  const best = useQuery({ queryKey: ["top", "best", bestCircle], queryFn: () => getBest(bestCircle), staleTime: 60_000 });
  const allBest = useMemo(() => measuredFrom(bestRows(best.data?.entries ?? [], area, tags.data), start), [best.data, area, tags.data, start]);
  const baseRows = useMemo(() => {
    if (topping) return rankRows;
    if (gu) return savedRows;
    if (social) return friends;
    if (inList) return listRows;
    if (!exploring) return home ? homeRows : [];
    // Đang đứng ở chính quán đó thì "cách 0 m" không nói được gì: để người dùng chọn chỗ đi.
    const own = area.type === "point" && area.from === "place" ? area.label : null;
    return measuredFrom(found.map((r) => (r.name === own && r.distance !== null && r.distance < 1 ? { ...r, distance: null } : r)), start);
  }, [topping, rankRows, gu, savedRows, social, friends, inList, listRows, exploring, found, start, home, homeRows, area]);
  const rows = useMemo(() => (gu || inList ? baseRows : withHonours(baseRows, allBest)), [gu, inList, baseRows, allBest]);
  // Đang xem gợi ý thì bản đồ vẫn cho thấy các quán khác quanh đó để tham khảo.
  const picked = tab === "explore" && picks !== null;
  const pickedKinds = [...new Set(picks?.map((r) => r.criteria.category) ?? [])];
  const around = useQuery({
    queryKey: ["around", circle.lat, circle.lng, circle.radius, pickedKinds],
    queryFn: ({ signal }) => searchPlaces(circle, { categories: pickedKinds, limit: 200 }, signal),
    enabled: picked,
  });
  const others = useMemo(
    () => (picked ? measuredFrom(otherRows(around.data?.places ?? [], rows, area, tags.data), start) : []),
    [picked, around.data, rows, area, tags.data, start],
  );
  // Chấm vinh danh đi theo loại đang xem.
  const shownKinds: Kind[] = topping
    ? group ? [GROUPS.find((g) => g.key === group)!.kind] : []
    : picked
      ? pickedKinds
      : exploring && tab === "explore"
        ? categories
        : [];
  const kindKey = shownKinds.join();
  const honoured = useMemo(
    () => (guide || trip || gu || social || inList ? [] : allBest.filter((r) => !kindKey || kindKey.split(",").includes(r.kind))),
    [guide, trip, gu, social, inList, allBest, kindKey],
  );
  const legend = honoured.length > 0 && !topping && !gu && !social && !inList;
  // Điện thoại: chú thích chấm vinh danh chiếm thêm một hàng dưới thanh tìm kiếm.
  const under = legend ? 44 : 0;
  // Quán ăn, cafe thì hỏi nhu cầu trước khi bày quán. Trạm xăng, hiệu thuốc chỉ cần gần nên hiện luôn.
  const wantsAdvice = !kinds.length || kinds.some((k) => k === "restaurant" || k === "cafe");
  const needStep = exploring && tab === "explore" && !guide && !picks && !listing && !query.trim() && wantsAdvice;
  const tripRow = trip?.row;
  const mapRows = useMemo(() => {
    if (tripRow) return [tripRow];
    if (guide) return [];
    // Quán được vinh danh nằm ngoài danh sách chỉ hiện biển tên khi đang chọn nó.
    const listed = needStep ? [] : [...rows, ...others];
    if (listed.some((r) => r.id === selectedId)) return listed;
    const chosen = (needStep ? undefined : rows.find((r) => r.id === selectedId)) ?? honoured.find((r) => r.id === selectedId);
    return chosen ? [...listed, chosen] : listed;
  }, [tripRow, needStep, guide, rows, others, honoured, selectedId]);
  const state = picks || browse.data ? "ready" : browse.isError ? "error" : "loading";
  const total = picks ? rows.length : (browse.data?.total ?? 0);
  /** Kết quả ô tìm đang hiện; null khi đang xem danh sách thường hay gợi ý. */
  const answer = !picks && tab === "explore" && browse.data && "understood" in browse.data ? browse.data : null;
  const answerWhere = answer?.center ? `quanh ${answer.center.label}` : null;
  // Đang bày kết quả của lượt tìm nào thì chạm quán được tính cho lượt đó.
  useEffect(() => {
    showing(
      picks
        ? picks.map((r) => ({ id: r.search_id, places: r.matches.map((m) => m.place.id) }))
        : answer
          ? [{ id: answer.search_id, places: answer.places.map((p) => p.id) }]
          : [],
    );
  }, [picks, answer]);
  const selected = rows.find((r) => r.id === selectedId) ?? others.find((r) => r.id === selectedId) ?? honoured.find((r) => r.id === selectedId) ?? null;
  const wide = (size?.w ?? 0) >= 768;

  // Link được chia sẻ mở thẳng quán hoặc danh sách.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shared = params.get("quan");
    const token = params.get("ds");
    if (!(shared || token) || !size) return;
    if (shared && params.has("viet")) sessionStorage.setItem(INVITE_KEY, shared);
    window.history.replaceState(null, "", window.location.pathname);
    if (shared) void openPlace(shared);
    else showList({ token: token! });
  }, [!!size]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phóng lại khi vùng, kết quả, tuyến đường hay cỡ màn hình đổi.
  const refit = () => setFitKey((k) => k + 1);
  useEffect(() => {
    const timer = setTimeout(refit, 50);
    return () => clearTimeout(timer);
  }, [circle.lat, circle.lng, circle.radius, picks, browse.data, nearby.data, wide, home, needStep, tab, scope, group, under, rankRows.length, gu && savedRows.length, social && friends.length, inList && listRows.length, guide?.pinned, homeHeight, home && !!me, trip?.fit, snap === "full" ? "half" : snap]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Hộp thoại, bảng chọn đã tự đóng bằng phím này thì quán đang xem giữ nguyên.
      if (event.key !== "Escape" || event.defaultPrevented || areaOpen || section) return;
      if (placing && !guide) setPlacing(false);
      else if (trip) directions.stop();
      else setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [areaOpen, section, placing, guide, trip, directions]);

  const criteria = picks?.[picks.length - 1]?.criteria ?? null;
  const search = query.trim();
  const filtering = area.type === "point" || kinds.length > 0 || search !== "" || picks !== null || openOnly;
  // Thu gọn vẫn phải thấy số kết quả và quán đầu tiên (hoặc nút gỡ lọc).
  const peek = 64 + (rows.length ? 188 : 248) + (filtering ? 52 : 0) + (rows[0]?.matched.length || rows[0]?.missed.length ? 48 : 0);

  const detailOpen = !!selected && !trip;
  // Máy tính: khung chat nằm bên phải, chi tiết quán chuyển sang chồng lên danh sách bên trái.
  const chatSide = chatOpen && wide;
  const chatSheet = chatOpen && !wide && !!size;
  const CHAT_WIDTH = chatWidth(size?.w ?? 0);
  const rightEdge = chatSide ? CHAT_WIDTH + 24 : detailOpen && (size?.w ?? 0) >= 1100 ? DETAIL_WIDTH + 24 : 16;
  // Thanh biểu tượng nhường chỗ khi đang chỉ đường, đang ghim hoặc (điện thoại) đang xem một quán.
  const docked = !trip && !guide && (wide || !detailOpen);
  const nav = wide || !docked ? 0 : DOCK_HEIGHT;
  const lowerSnap = snap === "full" ? "half" : snap;
  const padding = !size
    ? { top: 110, bottom: 200, left: 60, right: 60 }
    : wide
      ? home
        ? { top: 100, bottom: 250, left: 120, right: chatSide ? CHAT_WIDTH + 40 : detailOpen ? DETAIL_WIDTH + 40 : 120 }
        : chatSide
          ? { top: 90, bottom: 130, left: LIST_WIDTH + 30, right: size.w >= 1100 ? CHAT_WIDTH + 40 : 60 }
          : { top: 90, bottom: 130, left: LIST_WIDTH + 70, right: (detailOpen && size.w >= 1100 ? DETAIL_WIDTH : 0) + 110 }
      : chatSheet
        ? { top: 90, bottom: Math.round(size.h * CHAT_LOW) + 12, left: 40, right: 40 }
        : guide
        ? { top: 100, bottom: homeHeight + 20, left: 40, right: 40 }
        : home && !detailOpen
          ? { top: 100 + under, bottom: homeHeight + 16, left: 40, right: 40 }
          : { top: trip ? 120 : 100 + under, bottom: sheetHeight(lowerSnap, size.h - nav, peek) + nav + (trip ? 24 : 70), left: 52, right: 52 };

  const measureHome = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(() => setHomeHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const assistant = useAssistant({
    me,
    circle,
    criteria,
    pinned: area.type === "point" ? (area.pinned ?? null) : null,
    onAddPlace: () => {
      if (!wide) setChatOpen(false);
      setAdding(true);
    },
    onPin: ({ label, lat, lng, radius_m }, need) => {
      directions.stop();
      if (!wide) setChatOpen(false);
      setTab("explore");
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
      setTab("explore");
      setGuide(null);
      setExploring(true);
      setFromChat(true);
      setPicks(results);
      setKinds([]);
      setQuery("");
      setSelectedId(null);
    },
  });

  // Đăng nhập, đăng xuất: dọn cuộc trò chuyện và dữ liệu của người trước.
  const who = account?.email ?? null;
  const before = useRef(who);
  useEffect(() => {
    if (before.current === who) return;
    before.current = who;
    assistant.clear();
    for (const key of ["me", "history", "my-reviews", "lists"]) queries.removeQueries({ queryKey: [key] });
    // Danh sách của người trước thì đóng; link được gửi thì vẫn xem tiếp.
    if (listRef && "id" in listRef) {
      setListRef(null);
      setTab((now) => (now === "list" ? "explore" : now));
    }
  }, [who]); // eslint-disable-line react-hooks/exhaustive-deps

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
    // Điện thoại: xem quán thì khung chat nhường chỗ, cuộc trò chuyện vẫn còn đó.
    if (!wide) setChatOpen(false);
    // Ở màn đầu chỉ mở quán: không đổi vùng, không tự thêm điều lọc; đóng quán là về như cũ.
    setSelectedId(id);
    if (!wide) setSnap("half");
    // Mở xem là tín hiệu gu yếu; lỡ không gửi được cũng không chặn người dùng.
    record(id, "view").catch(() => {});
    hit(id, "view");
    logTouch(id, "open");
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
    setArea((a) => (a?.type === "point" ? { ...a, radius } : a));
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
    setTab("explore");
    setSelectedId(null);
  };

  const showTop = (open: Group | null = null) => {
    setGroup(open);
    directions.stop();
    setGuide(null);
    setPlacing(false);
    setSelectedId(null);
    setTab("top");
    if (!wide) setSnap(open ? "full" : "half");
    void queries.invalidateQueries({ queryKey: ["top"] });
  };

  const openRanking = (asked: TopAsk) => {
    setPeriod(asked.period);
    setScope(askedScope(asked.scope, area));
    if (!wide) setChatOpen(false);
    showTop(asked.group);
  };

  /** Mở một quán nằm ngoài danh sách (từ lịch sử đánh giá): đưa bản đồ tới quanh quán đó. */
  const openPlace = async (id: string) => {
    try {
      const place = await getPlace(id);
      moveTo({ type: "point", from: "place", label: place.name, at: { lat: place.lat, lng: place.lng }, radius: 500 });
      setTab("explore");
      setQuery("");
      setKinds([place.category]);
      setListing(true);
      setSelectedId(id);
      if (!wide) setSnap("half");
    } catch {
      setError("Chưa mở được quán này. Bạn thử lại nhé.");
    }
  };

  /** Tìm lại đúng vùng và tiêu chí của một lần hỏi cũ; kết quả theo dữ liệu hôm nay. */
  const replay = async (searches: SavedSearch[]) => {
    const spots = searches.map(({ area: a }) => ({ lat: a.lat, lng: a.lng, radius: a.radius_m }));
    const results = await Promise.all(searches.map((s, i) => searchCriteria(spots[i], s.criteria)));
    if (!wide) setChatOpen(false);
    moveTo({ type: "point", from: "name", label: "chỗ đã hỏi", at: spots[0], radius: spots[0].radius });
    setTab("explore");
    setQuery("");
    setKinds([]);
    setFromChat(false);
    setPicks(results);
    if (!wide) setSnap("half");
  };

  const showGu = (liked = false) => {
    directions.stop();
    setGuide(null);
    setPlacing(false);
    setSelectedId(null);
    setLikedOpen(liked);
    setTab("gu");
    if (!wide) setSnap("half");
    void queries.invalidateQueries({ queryKey: ["me"] });
  };

  const showPeople = (who: string | null = null) => {
    directions.stop();
    setGuide(null);
    setPlacing(false);
    setSelectedId(null);
    setViewing(who);
    setTab("people");
    if (!wide) {
      setChatOpen(false);
      setSnap("half");
    }
  };

  const showList = (ref: ListRef) => {
    directions.stop();
    setGuide(null);
    setPlacing(false);
    setSelectedId(null);
    if (tab !== "list") listFrom.current = { tab, viewing, liked: likedOpen };
    setListRef(ref);
    setTab("list");
    if (!wide) {
      setChatOpen(false);
      setSnap("half");
    }
  };

  const leaveList = () => {
    const from = listFrom.current;
    if (from.tab === "gu") showGu(from.liked);
    else if (from.tab === "people") showPeople(from.viewing);
    else if (from.tab === "top") showTop(group);
    else if (exploring) explore();
    else reset();
  };

  /** Mở quán từ bảng tin hoặc hồ sơ: đang có ghim thì mở tại chỗ, không thì đưa bản đồ tới. */
  const openFriendPlace = (id: string) => (friends.some((r) => r.id === id) ? select(id) : void openPlace(id));

  const dockKind = (kind: Kind) => {
    // Chạm lại loại đang xem là về màn đầu.
    if (tab === "explore" && exploring && !picks && kinds.length === 1 && kinds[0] === kind && !selectedId) return reset();
    if (!wide) setChatOpen(false);
    pickKind(kind);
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

  const searchMine = async (radius: number) => {
    setError(null);
    setLocating(true);
    try {
      const at = await request();
      setSelectedId(null);
      setArea({ type: "point", from: "me", label: "Quanh vị trí của bạn", at, radius });
    } catch (failed) {
      setError(`${(failed as Error).message} Bạn có thể ghim một điểm.`);
    } finally {
      setLocating(false);
    }
  };

  const reset = () => {
    moveTo(homeArea);
    setArea(null);
    setError(null);
    setExploring(false);
    setPlacing(false);
    setTab("explore");
    setKinds([]);
    setQuery("");
    setOpenOnly(false);
    setSnap("peek");
  };

  /** Trạm xăng, hiệu thuốc, tạp hóa: tự đặt bán kính, quanh bạn nếu biết, không thì quanh vùng đang xem. */
  const closeBy = (kind: Kind, from: Area): Area => {
    const radius = startRadius(kind as ServiceKind);
    if (nearMe) return { type: "point", from: "me", label: "Quanh vị trí của bạn", at: nearMe, radius };
    if (from.type === "point") return { ...from, radius };
    return { type: "point", from: "centre", label: `giữa ${from.name}`, at: circleOf(from), radius };
  };

  // Nút quay lại của điện thoại: đóng từng lớp một, hết lớp mới rời app.
  useBackButton(!home || chatOpen || areaOpen || section !== null || selectedId !== null || placing, () => {
    if (closeDialog()) return;
    if (chatOpen) setChatOpen(false);
    else if (trip) directions.stop();
    else if (guide) reset();
    else if (placing) setPlacing(false);
    else if (selectedId) setSelectedId(null);
    else if (areaOpen) setAreaOpen(false);
    else if (section) setSection(null);
    else if (tab === "list") leaveList();
    else if (tab === "gu" && likedOpen) setLikedOpen(false);
    else reset();
  });
  const online = useOnline();

  const pickKind = (kind: Kind) => {
    setTab("explore");
    // Vùng người dùng tự chọn thì giữ; đang đứng ở một quán thì về vùng mặc định.
    moveTo(isService(kind) ? closeBy(kind, area) : area.type === "point" && area.from === "place" ? homeArea : area);
    setKinds([kind]);
    // Quán ăn, cafe: mở nửa để thấy ô hỏi. Nơi cần gấp: mở nửa để thấy có gì đang mở. Còn lại thu gọn.
    setSnap(kind === "photobooth" ? "peek" : "half");
  };

  const openChat = () => {
    // Từ màn đầu, trợ lý tìm quanh chỗ bạn đứng nếu đã biết.
    if (home && nearMe) {
      autoArea.current = aroundMe(nearMe);
      setArea(autoArea.current);
    }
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
    if (status.data?.enabled || readIntent(text) || wantsNewPlace(text)) assistant.send(text);
  };

  const showDirections = (row: (typeof rows)[number]) => {
    record(row.id, "directions").catch(() => {});
    hit(row.id, "directions");
    logTouch(row.id, "directions");
    directions.go(row);
    setFocus(null);
    if (wide) return;
    setChatOpen(false);
    setSnap("half");
  };

  /** Những việc thẻ trong khung chat làm được với bản đồ. */
  const cards: CardActions = {
    me,
    centre: { lat: circle.lat, lng: circle.lng },
    locate: request,
    onDirections: showDirections,
    onPlace: (row) => {
      if (!wide) setChatOpen(false);
      void openPlace(row.id);
    },
    onMap: (kind, at, radius) => {
      const mine = !!me && distanceBetween(me, at) < 50;
      moveTo({ type: "point", from: mine ? "me" : "centre", label: mine ? "Quanh vị trí của bạn" : "vùng đang xem", at, radius });
      setTab("explore");
      setQuery("");
      setKinds([kind]);
      setListing(true);
      if (wide) return;
      setChatOpen(false);
      setSnap("half");
    },
  };

  const fallbackStart =
    area.type === "point" && area.from === "place"
      ? { ...nearestDistrict(area.at), live: false }
      : area.type === "point" && area.from !== "me"
      ? { label: area.from === "pin" ? "điểm đã ghim" : area.label, at: area.at, live: false }
      : { label: area.type === "district" ? `giữa ${area.name}` : "tâm vùng đang tìm", at: circle, live: false };

  const areaTitle = area.type === "district" ? area.name : area.from === "me" ? "Quanh bạn" : area.from === "pin" ? "Quanh ghim" : area.label[0].toUpperCase() + area.label.slice(1);
  const areaLabel = cityFirst && exploring ? "Cả Hà Nội" : area.type === "district" ? area.name : `${areaTitle}, ${formatDistance(area.radius)}`;
  const lines: Line[] = [
    { key: "area", label: areaLabel, onRemove: area.type === "point" && !(area.from === "me" && nearMe) ? () => moveTo(homeArea) : undefined },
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
    ...(openOnly ? [{ key: "open-only", label: "Đang mở", onRemove: () => setOpenOnly(false) }] : []),
  ];
  const urgent = !picks && !search && area.type === "point" && area.from !== "place" && kinds.length > 0 && kinds.every(isService) ? area : null;
  // Điện thoại chưa mở hết sheet: phiếu một hàng. Đang cần gấp hay quá nhiều dòng thì bớt cả chữ giải thích.
  const strip = !wide && snap !== "full";
  const compact = !wide && (snap === "peek" || (snap === "half" && (lines.length > 3 || !!urgent)));
  const measured = !gu && !social && !inList && !topping;
  const distances: Distances = {
    origin,
    centre: !measured ? null : answer?.center ? answer.center.label : area.type === "point" ? centreName(area) : null,
    locate: request,
    onOrigin: setOrigin,
  };
  const lastReply = [...assistant.messages].reverse().find((m) => m.from === "bot" && !m.invite)?.text ?? null;

  const header = (
    <div className="space-y-2 px-4 pb-2">
      {filtering && (strip ? <TicketStrip lines={lines} onClear={reset} /> : <Ticket lines={lines} onClear={reset} />)}
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-heading text-xl font-bold" aria-live="polite">
          {state !== "ready" ? "Địa điểm" : picks ? (total ? `${total} ${isPlain(picks) ? "quán" : "gợi ý"}` : "Chưa có gợi ý") : `${total} địa điểm`}{" "}
          {answerWhere ?? (cityFirst ? "trong thành phố" : area.type === "district" ? `ở ${area.name}` : area.from === "me" ? "quanh bạn" : area.from === "pin" ? "quanh ghim" : `quanh ${area.label}`)}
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
      {urgent && browse.data && (wide || snap !== "peek") && (
        <ServiceBanner
          key={`${kinds.join()}-${urgent.radius}`}
          what={kinds.map((k) => SERVICE_NAMES[k as ServiceKind]).join(", ")}
          radius={urgent.radius}
          open={browse.data.places.filter((p) => p.is_open === true).length}
          unknown={browse.data.places.filter((p) => p.is_open === null).length}
          onMe={urgent.from === "me" ? null : () => void searchMine(urgent.radius)}
          locating={locating}
          onRadius={(radius) => {
            setSelectedId(null);
            setArea({ ...urgent, radius });
          }}
        />
      )}
      {error && !areaOpen && !guide && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {picks && (wide || snap !== "peek") && (
        <Reasoning
          results={picks}
          said={fromChat && !assistant.busy && !chatOpen ? lastReply : null}
          onAll={() => {
            // Vừa hỏi cafe thì "cả danh sách" là cả danh sách cafe.
            setKinds([...new Set(picks.map((r) => r.criteria.category))]);
            setPicks(null);
            setListing(true);
          }}
        />
      )}
      {answer && !compact && answer.understood.length > 0 && <p className="text-sm text-pretty">Mình hiểu: {answer.understood.join(", ")}.</p>}
      {answer && !compact && answer.notes.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-muted px-3 py-2 text-sm text-pretty">
          {answer.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {!picks && !answer && !urgent && !compact && rows.length > 0 && (
        <p className="text-sm text-pretty text-muted-foreground">
          Danh sách chung, chưa theo nhu cầu của bạn: xếp theo sao, số nguồn nhắc tới, rồi độ gần.
          {total > rows.length && ` Đang xếp ${rows.length} quán gần tâm nhất.`} Ghim +N là còn N quán sát đó.
        </p>
      )}
    </div>
  );

  // Không có gợi ý nào thì phần giải thích ở đầu đã nói và đưa lối đi tiếp.
  // Ô tìm không ra quán nào: nói thẳng, đưa danh sách đúng loại, không lấy quán khác lấp chỗ.
  const nothing = answer && !rows.length;
  const list = nothing ? (
    <div className="space-y-2 px-4 py-2 text-center">
      <p className="font-heading text-xl font-semibold">Chưa có quán khớp</p>
      <p className="text-sm text-pretty text-muted-foreground">Mình chỉ đưa quán có dữ liệu khớp điều bạn gõ.</p>
      <Button
        className="h-11 px-5"
        onClick={() => {
          setQuery("");
          if (answer.category) setKinds([answer.category]);
          setListing(true);
        }}
      >
        Tự xem cả danh sách
      </Button>
    </div>
  ) : picks && !rows.length ? null : (
    <PlaceRows rows={rows} state={state} selectedId={selectedId} numbered={picks !== null} onSelect={select} onReset={reset} onRetry={() => browse.refetch()} distances={distances} />
  );

  const detail = (back: boolean) =>
    selected && (
      <PlaceDetailView
        key={selected.id}
        row={selected}
        back={back}
        catalog={tags.data}
        locate={request}
        distances={distances}
        onDirections={() => showDirections(selected)}
        onClose={() => setSelectedId(null)}
        onPerson={showPeople}
      />
    );

  const need = (
    <div className="space-y-3 px-4 pb-4">
      {filtering && (strip ? <TicketStrip lines={lines} onClear={reset} /> : <Ticket lines={lines} onClear={reset} />)}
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

  // Điện thoại đang xem một quán: các việc chính nằm sẵn dưới ngón cái.
  const actions = !wide && selected && !trip && <PlaceActions row={selected} onDirections={() => showDirections(selected)} />;

  const guPanel = (
    <GuPanel
      profile={profile}
      rows={savedRows}
      selectedId={selectedId}
      onSelect={select}
      onExplore={() => (exploring ? explore() : reset())}
      onList={(id) => showList({ id })}
      liked={likedOpen}
      onLiked={(open) => {
        setSelectedId(null);
        setLikedOpen(open);
        if (open && !wide) setSnap("full");
      }}
      distances={distances}
    />
  );

  const listPanel = (
    <ListPanel
      view={listView}
      rows={listRows}
      selectedId={selectedId}
      onSelect={select}
      onClose={leaveList}
      onDeleted={() => showGu()}
      onPerson={showPeople}
      token={listRef && "token" in listRef ? listRef.token : null}
      distances={distances}
    />
  );

  const topPanel = (
    <TopPanel
      group={group}
      period={period}
      scope={scope}
      here={area.type === "point" ? areaLabel : null}
      onPeriod={(next) => {
        setSelectedId(null);
        setPeriod(next);
      }}
      onScope={(next) => {
        setSelectedId(null);
        setScope(next);
      }}
      rows={rankRows}
      minScore={ranking.data?.min_score}
      state={ranking.data ? "ready" : ranking.isError ? "error" : "loading"}
      selectedId={selectedId}
      onGroup={(next) => {
        setSelectedId(null);
        setGroup(next);
        if (next && !wide) setSnap("full");
      }}
      onSelect={select}
      onRetry={() => void ranking.refetch()}
    />
  );

  const peoplePanel = <PeoplePanel viewing={viewing} profile={person} onView={showPeople} onPlace={openFriendPlace} onSignIn={() => setSection("login")} />;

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

  const hint = account?.likes.length || about?.likes.length ? `Thử hỏi: ${examplesFor(account?.likes ?? about?.likes ?? [])[0]}` : "Kể nhu cầu, mình chọn quán và nói vì sao";
  const themeButton = (
    <RoundButton label={dark ? "Chuyển giao diện sáng" : "Chuyển giao diện tối"} onClick={flip} onMap>
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </RoundButton>
  );
  const pills = (
    <FilterPills
      tab={tab}
      openOnly={openOnly}
      nearMe={exploring && area.type === "point" && area.from === "me"}
      locating={locating}
      onEveryone={() => (social || gu || inList ? (exploring ? explore() : reset()) : undefined)}
      onFollowing={() => (account ? showPeople() : (showPeople(), setSection("login")))}
      onMine={() => showGu()}
      onOpenOnly={() => {
        setSelectedId(null);
        setOpenOnly((on) => !on);
      }}
      onLocate={locate}
      corner={size && !wide && !trip && !inList ? themeButton : undefined}
    />
  );
  const dock = <Dock tab={tab} kinds={exploring ? categories : []} chatting={chatOpen && wide} onKind={dockKind} onChat={openChat} onGu={() => showGu()} />;
  const askPill = <AskPill hint={hint} onClick={openChat} />;
  const friendsButton = (
    <RoundButton label="Bạn bè" onClick={() => showPeople()} pressed={social} onMap={!wide}>
      <UsersRound className="size-5" />
    </RoundButton>
  );
  const rankButton = (
    <button
      type="button"
      aria-label="Xếp hạng"
      aria-pressed={topping}
      onClick={() => showTop()}
      className={`tap puff pointer-events-auto flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-[scale] active:scale-95 max-md:w-11 md:px-4 ${topping ? "bg-pink text-pink-foreground" : "bg-card text-card-foreground"}`}
    >
      <Trophy aria-hidden className="size-5" />
      <span className="max-md:hidden">Xếp hạng</span>
    </button>
  );
  const addButton = (
    <button
      type="button"
      onClick={() => setAdding(true)}
      className="tap puff pointer-events-auto flex h-11 w-fit items-center gap-1.5 rounded-full bg-card px-4 max-md:mt-5 text-sm font-semibold text-card-foreground transition-[scale] active:scale-95"
    >
      <Plus aria-hidden className="size-5" />
      Thêm quán
    </button>
  );
  const mapTools = (
    <>
      <RoundButton label={dark ? "Chuyển giao diện sáng" : "Chuyển giao diện tối"} onClick={flip} onMap>
        {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
      </RoundButton>
      {!trip && !guide && (
        <RoundButton label="Ghim một điểm" onClick={() => setPlacing((p) => !p)} pressed={placing} onMap>
          <MapPin className="size-5" />
        </RoundButton>
      )}
    </>
  );
  const locateButton = (
    <RoundButton label={trip ? "Về chỗ tôi đang đứng" : "Dùng vị trí của tôi"} onClick={trip ? () => void request().then((at) => setFocus({ ...at }), () => {}) : locate} onMap>
      <LocateFixed className="size-5" />
    </RoundButton>
  );
  /** Điện thoại: đang xem một quán thì thanh trên cùng ghi tên quán. */
  const naming = !wide && detailOpen;

  return (
    <main data-home={home || undefined} data-honour={legend || undefined} className="explore relative h-dvh w-full overflow-hidden bg-background text-foreground">
      <div className="absolute inset-0 isolate">
        {dark !== null && (
          <ExploreMap
            rows={mapRows}
            honoured={honoured}
            frame={home ? homeFrame : !topping ? null : scope === "ha_noi" ? CITY : rankCircle}
            home={home}
            numbered={(topping || (tab === "explore" && picks !== null)) && !trip}
            route={trip?.route?.points ?? null}
            going={tripRow && !trip?.route ? tripRow : null}
            focus={focus}
            area={topping && scope !== "here" ? (rankArea ?? HOME) : cityFirst && exploring ? HOME : area}
            selectedId={selected?.id ?? null}
            dark={dark}
            placing={placing || addPick}
            padding={padding}
            covered={wide ? { left: home || guide ? 0 : LIST_WIDTH, right: chatSide ? CHAT_WIDTH + 24 : detailOpen ? DETAIL_WIDTH + 24 : 0 } : undefined}
            fitKey={fitKey}
            me={me}
            pending={areaOpen ? (point?.at ?? null) : adding || editing ? addAt : null}
            fitRows={topping ? rankRows.length > 0 : gu ? savedRows.length > 0 : social ? friends.length > 0 : inList ? listRows.length > 0 : exploring && (picks !== null || typed !== "" || area.type === "district")}
            onSelect={select}
            onDrop={(at) => (addPick ? (setAddAt(at), setAddPick(false)) : choosePoint({ from: "pin", label: "Quanh điểm bạn ghim", at }))}
          />
        )}
      </div>

      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 space-y-2 p-3 pb-0 md:w-[min(676px,calc(100vw-72px))]">
        <div className="flex items-center gap-2">
          {size && wide && friendsButton}
          <div className="enamel pointer-events-auto flex h-11 min-w-0 flex-1 items-center gap-2 !rounded-full bg-primary pr-1 pl-3.5 text-primary-foreground">
            {naming ? (
              <>
                <span className="font-heading min-w-0 flex-1 truncate text-base font-semibold">{selected!.name}</span>
                <button type="button" aria-label="Đóng quán đang xem" onClick={() => setSelectedId(null)} className="tap flex size-9 shrink-0 items-center justify-center rounded-full">
                  <X aria-hidden className="size-5" />
                </button>
              </>
            ) : (
              <>
                <Search aria-hidden className="size-4 shrink-0 max-md:hidden" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    directions.stop();
                    setSelectedId(null);
                    setPicks(null);
                    setTab("explore");
                    setGuide(null);
                    setPlacing(false);
                    setExploring(true);
                    if (!wide) setChatOpen(false);
                    setQuery(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.currentTarget.blur();
                    if (!wide) setSnap("half");
                  }}
                  aria-label="Tìm quán theo tên hoặc đường"
                  placeholder="Tìm quán"
                  className="h-9 w-full min-w-0 flex-1 bg-transparent text-base text-primary-foreground placeholder:text-primary-foreground/80 focus-visible:outline-2 focus-visible:outline-pink"
                />
                <button
                  type="button"
                  onClick={openAreaDialog}
                  aria-label={`Đổi vùng tìm. Đang xem ${areaLabel}`}
                  className="tap flex h-9 max-w-28 shrink-0 items-center gap-1 rounded-full bg-card px-2.5 text-card-foreground md:max-w-36"
                >
                  {cityFirst && exploring ? (
                    <span className="font-heading truncate text-xs font-semibold">Cả Hà Nội</span>
                  ) : area.type === "district" ? (
                    <span className="font-heading truncate text-xs font-semibold">{area.name}</span>
                  ) : (
                    <span className="flex min-w-0 flex-col items-start leading-[1.3]">
                      <span className="max-w-full truncate text-[11px]">{areaTitle}</span>
                      <span className="font-heading text-[11px] font-semibold">{formatDistance(area.radius)}</span>
                    </span>
                  )}
                  <ChevronDown aria-hidden className="size-4 shrink-0" />
                </button>
              </>
            )}
          </div>
          {!naming && rankButton}
          {!naming && !trip && !guide && wide && addButton}
          {/* Điện thoại: nút cá nhân cạnh thanh tìm kiếm; máy tính ở góc trên bên phải. */}
          {size && !wide && !naming && <ProfileMenu onOpen={setSection} className="tap size-10 rounded-full bg-card text-card-foreground shadow-[0_2px_9px_rgb(20_20_30/0.18)]" />}
        </div>
        {/* Điện thoại: nút thêm quán ngay dưới thanh tìm kiếm (máy tính để ở hàng trên, vì khung danh sách bắt đầu ngay dưới thanh). */}
        {!wide && size && !naming && !trip && !guide && !chatOpen && snap !== "full" && addButton}
        {/* Danh sách kéo hết cỡ thì chú thích nhường chỗ, không đè lên quán. */}
        {legend && (wide || home || snap !== "full" || !!selected) && (
          <p className="flex w-fit items-center gap-2.5 rounded-full bg-card py-1.5 pr-3 pl-3.5 text-sm font-medium shadow-md md:fixed md:top-[68px] md:left-[412px]">
            <span aria-hidden className="glow-dot" style={{ "--glow": "var(--sign)" } as React.CSSProperties} />
            Đang được nhiều người chấm cao
          </p>
        )}
      </div>

      {!online && (
        <p role="alert" className="fixed inset-x-3 top-28 z-60 mx-auto w-fit max-w-sm rounded-2xl bg-sign px-4 py-2 text-center text-sm font-semibold text-sign-foreground shadow-lg md:top-[4.25rem]">
          Đang mất mạng, số liệu có thể đã cũ.
        </p>
      )}

      {size && wide && (
        <div className="fixed top-3 z-30 transition-[right] duration-250" style={{ right: chatSide ? CHAT_WIDTH + 24 : detailOpen ? DETAIL_WIDTH + 24 : 12 }}>
          <ProfileMenu onOpen={setSection} className="size-11 rounded-full bg-card text-card-foreground shadow-[0_2px_9px_rgb(20_20_30/0.18)]" />
        </div>
      )}

      {addPick && (
        <div role="status" className="fixed top-36 right-[76px] left-3 z-50 mx-auto flex max-w-sm items-center justify-between gap-2 rounded-lg bg-sign py-1 pr-1 pl-3 text-sm font-semibold text-sign-foreground shadow-lg md:right-3">
          Chạm vào bản đồ chỗ quán đứng
          <Button variant="ghost" className="h-11 px-3" onClick={() => setAddPick(false)}>
            Thôi
          </Button>
        </div>
      )}

      {addView && (
        <div role="status" className="fixed top-36 right-3 left-3 z-50 mx-auto flex max-w-sm items-center justify-between gap-2 rounded-lg bg-sign py-1 pr-1 pl-3 text-sm font-semibold text-sign-foreground shadow-lg">
          Đang xem quán trùng tên
          <Button
            variant="ghost"
            className="h-11 px-3"
            onClick={() => {
              setAddView(false);
              setSelectedId(null);
            }}
          >
            Quay lại phiếu
          </Button>
        </div>
      )}

      {(adding || editing) && (
        <AddPlace
          key={editing?.id ?? "new"}
          edit={editing}
          at={addAt}
          onAt={setAddAt}
          picking={addPick || addView}
          onPick={() => setAddPick(true)}
          onLocate={request}
          catalog={tags.data}
          onClose={() => {
            setAdding(false);
            setEditing(null);
            queries.invalidateQueries({ queryKey: ["my-suggestions"] });
            setAddAt(null);
            setAddPick(false);
            setAddView(false);
          }}
          onSignIn={() => setSection("login")}
          onOpenPlace={(id) => {
            setAddView(true);
            void openPlace(id);
          }}
        />
      )}

      {placing && !guide && (
        <div role="status" className="fixed top-36 right-[76px] left-3 z-30 mx-auto flex max-w-sm md:right-3 items-center justify-between gap-2 rounded-lg bg-sign py-1 pr-1 pl-3 text-sm font-semibold text-sign-foreground shadow-lg">
          Chạm vào bản đồ để ghim
          <Button variant="ghost" className="h-11 px-3" onClick={() => setPlacing(false)}>
            Thôi
          </Button>
        </div>
      )}

      {/* Công cụ bản đồ: điện thoại xếp dọc dưới nút cá nhân; máy tính ở góc dưới bên phải. */}
      {size && !wide && !chatOpen && !guide && !detailOpen && (home || trip || snap !== "full") && (
        <div className="pointer-events-none fixed right-3 z-20 flex flex-col gap-2.5" style={{ top: 64 + under }}>
          {friendsButton}
          {locateButton}
          {!trip && !guide && (
            <RoundButton label="Ghim một điểm" onClick={() => setPlacing((p) => !p)} pressed={placing} onMap>
              <MapPin className="size-5" />
            </RoundButton>
          )}
          {(trip || inList) && themeButton}
        </div>
      )}
      {size && wide && (
        <div className="pointer-events-none fixed bottom-6 z-20 flex flex-col gap-2.5 transition-[right] duration-250" style={{ right: rightEdge }}>
          {mapTools}
          {locateButton}
        </div>
      )}
      {/* Điện thoại đang có sheet: hàng lọc nổi ngay trên sheet. */}
      {size && !wide && !home && !guide && !trip && !inList && !chatOpen && !detailOpen && snap !== "full" && (
        <div className="pointer-events-none fixed inset-x-3 z-20 transition-[bottom] duration-180" style={{ bottom: sheetHeight(snap, size.h - nav, peek) + nav + 10 }}>
          {pills}
        </div>
      )}

      {size &&
        (wide ? (
          <>
            {guide ? (
              <section aria-label="Ghim vị trí" className="fixed top-[64px] left-3 z-20 max-h-[calc(100dvh-76px)] overflow-y-auto rounded-3xl bg-card shadow-xl" style={{ width: LIST_WIDTH - 24 }}>
                {pinGuide}
              </section>
            ) : (
              !home && (
                <section
                  aria-label={trip ? "Chỉ đường" : gu ? "Gu" : social ? "Bạn bè" : inList ? "Danh sách đã lưu" : topping ? "Bảng xếp hạng" : "Danh sách địa điểm"}
                  className="fixed top-[64px] bottom-3 left-3 z-20 flex flex-col overflow-hidden rounded-3xl bg-card shadow-xl"
                  style={{ width: LIST_WIDTH - 24 }}
                >
                  <div className="min-h-0 flex-1 overflow-y-auto pt-3">
                    {trip ? (
                      way
                    ) : tab !== "explore" ? (
                      <>
                        {/* Danh sách và mục Đã thích có nút "Quay lại" của riêng nó. */}
                        {!inList && !(gu && likedOpen) && (
                          <Button variant="ghost" className="mx-2 mb-1 h-11 rounded-full underline" onClick={exploring ? explore : reset}>
                            Về khám phá
                          </Button>
                        )}
                        {gu ? guPanel : social ? peoplePanel : inList ? listPanel : topPanel}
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
                </section>
              )
            )}
            {docked && (
              <div className="pointer-events-none fixed bottom-6 z-20 flex flex-col items-center gap-2 transition-[right] duration-250" style={{ left: home ? TOOLS : LIST_WIDTH, right: rightEdge + TOOLS - 16 }}>
                {home && <div className="w-[420px] max-w-full space-y-2"><FirstAsk />{askPill}{pills}</div>}
                <nav aria-label="Điều hướng chính" className="max-w-full">
                  {dock}
                </nav>
              </div>
            )}
            {detailOpen && (
              <aside
                aria-label="Chi tiết quán"
                className={`fixed bottom-3 z-40 animate-in overflow-y-auto rounded-3xl bg-card pt-3 shadow-xl duration-200 fade-in ${chatSide ? "top-[64px] left-3" : "top-3 right-3"}`}
                style={{ width: chatSide ? LIST_WIDTH - 24 : DETAIL_WIDTH }}
              >
                {detail(false)}
              </aside>
            )}
          </>
        ) : (
          <>
            {guide ? (
              <section key="guide" ref={measureHome} aria-label="Ghim vị trí" className="fixed inset-x-0 bottom-0 z-20 rounded-t-3xl bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_rgb(20_20_30/0.25)]">
                {pinGuide}
              </section>
            ) : home && !selected ? (
              <div key="home" ref={measureHome} className="pointer-events-none fixed inset-x-0 bottom-0 z-20 space-y-2">
                <div className="space-y-2 px-3">
                  <FirstAsk />
                  {askPill}
                  {pills}
                </div>
                <nav aria-label="Điều hướng chính" className="pointer-events-auto !mt-0 pt-2 pb-[calc(env(safe-area-inset-bottom)+4px)]" style={{ minHeight: DOCK_HEIGHT }}>
                  {dock}
                </nav>
              </div>
            ) : (
              <>
                <Sheet resetKey={`${tab}-${selected?.id}-${viewing}-${needStep}`} snap={snap} viewport={size.h} peek={peek} bottom={nav} onSnap={setSnap} footer={actions}>
                  {trip ? way : selected ? detail(true) : gu ? guPanel : social ? peoplePanel : inList ? listPanel : topping ? topPanel : needStep ? need : (
                    <>
                      {header}
                      {list}
                    </>
                  )}
                </Sheet>
                {docked && (
                  <nav aria-label="Điều hướng chính" className="fixed inset-x-0 bottom-0 z-30 flex flex-col justify-end border-t border-border bg-muted pb-[env(safe-area-inset-bottom)]" style={{ minHeight: DOCK_HEIGHT }}>
                    {dock}
                  </nav>
                )}
              </>
            )}
          </>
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
          setSnap("half");
          if (!wide) setChatOpen(false);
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
          if (!wide) setChatOpen(false);
          setSnap(chosen.length === 1 && chosen[0] === "photobooth" ? "peek" : "half");
        }}
      />
      <ChatDrawer
        open={chatOpen}
        side={wide}
        width={CHAT_WIDTH}
        tall={chatTall}
        onTall={setChatTall}
        actions={cards}
        enabled={status.isPending ? null : (status.data?.enabled ?? false)}
        assistant={assistant}
        found={picks ? rows.length : null}
        onRanking={openRanking}
        onReplay={replay}
        onSignIn={() => setSection("login")}
        onOpenChange={(open) => {
          setChatOpen(open);
          if (open) return;
          setChatTall(false);
          if (picks && !wide) setSnap("half");
        }}
      />
      <AccountDialog
        section={section}
        onSection={setSection}
        onPlace={(id) => void openPlace(id)}
        onEditSuggestion={(item) => {
          setAddAt({ lat: item.lat, lng: item.lng });
          setEditing(item);
        }}
      />
    </main>
  );
}
