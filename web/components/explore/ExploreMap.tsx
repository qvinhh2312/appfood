"use client";

import { AttributionControl, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LatLng } from "@/lib/distance";
import type { Area as Circle } from "@/lib/geo";
import { circleOf, pinReason, type Area, type Row } from "@/lib/explore";
import { icon3d, iconKey } from "@/lib/icons";
import { circleRing } from "@/lib/geo";
import { layoutPins, type Pin } from "@/lib/pins";
import { KINDS } from "./kinds";

const OVERRIDE = process.env.NEXT_PUBLIC_MAP_STYLE;
const styleFor = (dark: boolean) =>
  OVERRIDE || `https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}`;
const LONG_PRESS_MS = 600;
const WORLD: [number, number][] = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
];

export type Padding = { top: number; bottom: number; left: number; right: number };
const NO_PADDING: Padding = { top: 0, bottom: 0, left: 0, right: 0 };

type Props = {
  rows: Row[];
  /** Quán được vinh danh: vẽ chấm phát sáng. */
  honoured: Row[];
  /** Khung nhìn khi chưa có quán nào để ôm; bỏ trống thì lấy vùng đang xem. */
  frame: Circle | null;
  area: Area;
  selectedId: string | null;
  dark: boolean;
  placing: boolean;
  /** Phần bản đồ bị thanh tìm kiếm, sheet và các khung che. */
  padding: Padding;
  /** Bề ngang hai bên bị khung che hẳn (máy tính). */
  covered?: { left: number; right: number };
  /** Tăng lên khi cần đưa khung nhìn về vừa các quán. */
  fitKey: number;
  me: LatLng | null;
  /** Màn đầu: chưa tìm gì thì không vẽ vùng, chỉ quanh chỗ bạn đứng. */
  home: boolean;
  /** Gợi ý có thứ tự thì ghim mang số; xem tự do thì không. */
  numbered: boolean;
  /** Tuyến đang chỉ đường, dạng [kinh độ, vĩ độ]. */
  route: [number, number][] | null;
  /** Nơi đang xin đường tới mà chưa có tuyến: khung nhìn ôm nơi đó, không nhảy về vùng đang xem. */
  going: LatLng | null;
  /** Chỗ cần đưa tới giữa bản đồ (một chặng, hoặc vị trí của bạn). */
  focus: LatLng | null;
  /** Điểm vừa thả, đang chờ chọn bán kính. */
  pending: LatLng | null;
  /** Đang xem gợi ý thì khung nhìn vừa các quán, không phải cả vùng. */
  fitRows: boolean;
  onSelect: (id: string) => void;
  onDrop: (at: LatLng) => void;
};

function el(tag: string, className: string, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text; // tên quán chỉ đi qua textContent
  return node;
}

function image(key: string, size: number) {
  const node = document.createElement("img");
  node.src = icon3d(key);
  node.alt = "";
  node.draggable = false;
  node.width = node.height = size;
  return node;
}

/** Huy hiệu tròn trắng nhỏ có biểu tượng 3D, tên đậm và một dòng nghiêng bên cạnh; chật thì còn
    chấm. Nút luôn rộng đúng 44 px quanh toạ độ, chữ treo ra ngoài nên cũng bấm được. */
function pinElement(pin: Pin, row: Row, selected: boolean, numbered: boolean) {
  const kind = KINDS[row.kind];
  const dot = pin.tier === "dot";
  const button = el("button", "flex size-11 cursor-pointer items-center justify-center rounded-full") as HTMLButtonElement;
  button.type = "button";
  button.style.zIndex = String(selected ? 30 : dot ? 1 : Math.max(2, 25 - row.rank));
  if (dot) {
    const mark = el("span", `block size-3 rounded-full border-2 border-white shadow ${kind.plate}`);
    button.append(mark);
  } else {
    const medal = el(
      "span",
      `relative flex size-8 shrink-0 items-center justify-center rounded-full bg-white shadow-[0_2px_7px_rgb(20_20_30/0.22)] ${selected ? "outline-3 outline-pink" : ""}`,
    );
    if (row.friend) {
      medal.append(el("span", "font-heading flex size-7 items-center justify-center rounded-full bg-pink text-[13px] leading-[1.35] font-bold text-pink-foreground uppercase", [...row.friend.name][0] ?? "?"));
    } else {
      const picture = image(iconKey(row.kind, row.name), 22);
      picture.className = "icon3d";
      medal.append(picture);
    }
    // Chấm màu góc trên: loại quán; số thứ hạng khi đang xem gợi ý.
    const ranked = numbered && !row.extra;
    medal.append(
      el(
        "span",
        ranked
          ? "absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-pink px-0.5 text-[10px] leading-none font-bold text-pink-foreground"
          : `absolute -top-0.5 -right-0.5 block size-2.5 rounded-full border-[1.5px] border-white ${kind.plate}`,
        ranked ? String(row.rank) : "",
      ),
    );
    button.append(medal);
    if (pin.tier !== "icon") {
      const words = el(
        "span",
        `map-label pointer-events-auto absolute top-1/2 flex w-[112px] -translate-y-1/2 flex-col ${pin.tier === "left" ? "right-full -mr-1 items-end text-right" : "left-full -ml-1 items-start text-left"}`,
      );
      words.append(
        el("span", "font-heading line-clamp-2 max-w-full text-[11px] leading-[1.3] font-semibold", row.name),
        el("span", "max-w-full truncate text-[10.5px] leading-[1.3] italic", pinReason(row)),
      );
      button.append(words);
    }
  }
  // Chấm không mang số: vùng đông chỉ cần thấy là còn nhiều, chạm thì phóng to.
  if (pin.hidden.length && !dot) {
    button.append(
      el(
        "span",
        "absolute bottom-0 left-1/2 flex h-3.5 min-w-5 -translate-x-1/2 items-center justify-center rounded-full bg-foreground px-1 text-[10px] leading-none font-bold text-background",
        `+${pin.hidden.length}`,
      ),
    );
  }
  button.setAttribute(
    "aria-label",
    pin.hidden.length
      ? `${row.name} và ${pin.hidden.length} quán sát bên, chạm để phóng to`
      : [numbered && !row.extra && `Gợi ý ${row.rank}`, row.name, kind.label, pinReason(row)].filter(Boolean).join(", "),
  );
  return button;
}

// Nền sáng gần trắng, đường trắng viền mảnh, nước và cây xanh nhạt; nền tối trung tính. Ghim mới là thứ
// nổi lên. `land` sáng khớp --map-land trong globals.css (quầng chữ trên ghim).
const PALETTE = {
  light: { land: "#F4F4F2", water: "#BFE3F4", green: "#D6EECB", block: "#EBEBE8", edge: "#DFDFDB", road: "#FFFFFF", minor: "#FFFFFF", casing: "#DEDEDA", label: "#4E4E54", place: "#6C6894", halo: "#FFFFFF" },
  dark: { land: "#141417", water: "#14324A", green: "#1B2E22", block: "#1D1D22", edge: "#25252B", road: "#4A4A55", minor: "#33333C", casing: "#1D1D22", label: "#C9C6D0", place: "#B8B4D6", halo: "#141417" },
};

/** Tên đường, tên khu lấy tên tại chỗ (tiếng Việt) thay vì bản tiếng Anh của nền bản đồ. */
function restyle(instance: MapLibre, dark: boolean) {
  // Nền riêng đặt qua biến môi trường thì giữ nguyên màu của nó.
  const tone = OVERRIDE ? null : PALETTE[dark ? "dark" : "light"];
  for (const layer of instance.getStyle().layers) {
    const id = layer.id;
    if (layer.type === "symbol") {
      const field = JSON.stringify(layer.layout?.["text-field"] ?? "");
      if (!field.includes("name")) continue;
      instance.setLayoutProperty(id, "text-field", ["coalesce", ["get", "name:vi"], ["get", "name"]]);
      if (tone) {
        instance.setPaintProperty(id, "text-color", /^label_/.test(id) ? tone.place : tone.label);
        instance.setPaintProperty(id, "text-halo-color", tone.halo);
        instance.setPaintProperty(id, "text-halo-width", 1.5);
      }
    } else if (!tone) continue;
    else if (layer.type === "background") instance.setPaintProperty(id, "background-color", tone.land);
    else if (layer.type === "fill") {
      const color = id.includes("water") ? tone.water : /park|wood|grass/.test(id) ? tone.green : id.includes("building") ? tone.block : id.includes("residential") ? tone.land : null;
      if (color) instance.setPaintProperty(id, "fill-color", color);
      if (id.includes("water")) instance.setPaintProperty(id, "fill-opacity", 1);
      if (id.includes("building")) instance.setPaintProperty(id, "fill-outline-color", tone.edge);
    } else if (layer.type === "line" && id.includes("water")) instance.setPaintProperty(id, "line-color", tone.water);
    else if (layer.type === "line" && /highway|road/.test(id)) {
      instance.setPaintProperty(id, "line-color", id.includes("casing") ? tone.casing : /major|motorway/.test(id) ? tone.road : tone.minor);
    }
  }
}

function honourElement(row: Row) {
  // Vùng chạm 44 px quanh chấm nhỏ.
  const button = el("button", "z-0 flex size-11 cursor-pointer items-center justify-center rounded-full") as HTMLButtonElement;
  button.type = "button";
  const dot = el("span", "glow-dot");
  dot.style.setProperty("--glow", KINDS[row.kind].glow);
  button.append(dot);
  return button;
}

export default function ExploreMap(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const markers = useRef(new Map<string, { marker: Marker; key: string }>());
  const latest = useRef(props);
  const icons = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(0); // đổi khi khung nhìn hoặc style đổi

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    setWorkerUrl(new URL("/maplibre/maplibre-gl-worker.mjs", location.origin).href);
    const instance = new MapLibre({
      container: container.current!,
      style: styleFor(latest.current.dark),
      center: [105.7872, 21.0355],
      zoom: 14.4,
      attributionControl: false,
    });
    const narrow = window.innerWidth < 768;
    // compact: false để chữ ghi nguồn luôn hiện, không thành nút bấm mới mở; điện thoại thu nhỏ bằng CSS.
    instance.addControl(new AttributionControl({ compact: false, customAttribution: "Overture Maps" }), narrow ? "top-left" : "bottom-left");
    map.current = instance;
    const bump = () => setView((v) => v + 1);
    instance.on("moveend", bump);
    instance.on("styledata", () => {
      // Đổi style là mất lớp tự thêm, nên thêm lại vòng bán kính.
      if (instance.isStyleLoaded() && !instance.getSource("radius")) bump();
    });
    instance.on("load", bump);
    // Tô nền ngay khi đọc xong style, chưa cần đợi ô bản đồ: không bị lỡ nhịp lúc đang tải.
    instance.on("style.load", () => restyle(instance, latest.current.dark));
    // Vòng bán kính và tuyến đường thêm không kịp vì ô còn đang tải thì thêm lại lúc bản đồ yên.
    instance.on("idle", () => {
      if (!instance.getSource("radius")) bump();
    });
    // Điện thoại có thể thu hồi đồ hoạ; mất lúc style chưa tải xong thì bản đồ trắng luôn.
    instance.on("webglcontextrestored", () => {
      setTimeout(() => {
        if (map.current === instance && !instance.style?.loaded()) instance.setStyle(styleFor(latest.current.dark), { diff: false });
      });
    });

    instance.on("click", (event) => {
      if (latest.current.placing) latest.current.onDrop(event.lngLat);
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => clearTimeout(timer);
    instance.on("touchstart", (event) => {
      cancel();
      if (event.points.length === 1)
        timer = setTimeout(() => latest.current.onDrop(event.lngLat), LONG_PRESS_MS);
    });
    for (const type of ["touchend", "touchcancel", "movestart", "zoomstart"] as const) {
      instance.on(type, cancel);
    }
    instance.on("contextmenu", (event) => latest.current.onDrop(event.lngLat));
    const held = markers.current;
    return () => {
      cancel();
      held.clear();
      instance.remove();
      map.current = null;
    };
  }, []);

  const { rows, honoured, area, selectedId, dark, placing, fitKey, me, pending, home, numbered, route, focus, covered } = props;

  const firstDark = useRef(dark);
  useEffect(() => {
    if (firstDark.current === dark) return;
    firstDark.current = dark;
    map.current?.setStyle(styleFor(dark), { diff: false });
  }, [dark]);

  // Vòng bán kính chỉ vẽ khi người dùng đã chọn điểm và bán kính.
  useEffect(() => {
    const instance = map.current;
    // Đã thêm lớp rồi thì đổ dữ liệu được ngay. Đợi isStyleLoaded() là mất tuyến: nó trả false mỗi
    // khi còn ô đang tải, kể cả lúc tuyến mới vừa về sau khi đổi phương tiện.
    if (!instance || !(instance.getSource("radius") || instance.isStyleLoaded())) return;
    const ring =area.type === "point" && area.from !== "place" && !home && !route ? circleRing(area.at, area.radius) : null;
    const data = {
      type: "FeatureCollection" as const,
      features: ring ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: ring } }] : [],
    };
    // Cả thế giới khoét một lỗ đúng bằng vùng chọn: phần ngoài mờ đi để mắt dồn vào trong.
    const shade = {
      type: "FeatureCollection" as const,
      features: ring ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [WORLD, ring] } }] : [],
    };
    const line = {
      type: "FeatureCollection" as const,
      features: route ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: route } }] : [],
    };
    const source = instance.getSource<GeoJSONSource>("radius");
    if (source) {
      source.setData(data);
      instance.getSource<GeoJSONSource>("shade")?.setData(shade);
      instance.getSource<GeoJSONSource>("route")?.setData(line);
    } else {
      instance.addSource("shade", { type: "geojson", data: shade });
      instance.addLayer({ id: "shade", type: "fill", source: "shade", paint: { "fill-color": dark ? "#000000" : "#17171A", "fill-opacity": dark ? 0.5 : 0.22 } });
      instance.addSource("radius", { type: "geojson", data });
      instance.addLayer({
        id: "radius",
        type: "line",
        source: "radius",
        paint: { "line-color": dark ? "#FF6FA8" : "#B3155B", "line-width": 3 },
      });
      instance.addSource("route", { type: "geojson", data: line });
      const round = { "line-cap": "round" as const, "line-join": "round" as const };
      instance.addLayer({ id: "route-edge", type: "line", source: "route", layout: round, paint: { "line-color": dark ? "#101013" : "#FFFFFF", "line-width": 10 } });
      instance.addLayer({ id: "route", type: "line", source: "route", layout: round, paint: { "line-color": dark ? "#FF6FA8" : "#B3155B", "line-width": 6 } });
    }
  }, [area, dark, view, home, route]);

  /** Ghim đỏ: chỉ biểu tượng. Lớp ngoài để MapLibre đặt vị trí, lớp trong chạy chuyển động cắm. */
  const pinMark = () => {
    const holder = el("span", "z-30 block");
    const drop = el("span", "pin-plant block");
    const shape = el("span", "block");
    shape.append(icons.current!.querySelector('[data-kind="pin"] svg')!.cloneNode(true));
    drop.append(shape);
    holder.append(drop);
    return holder;
  };

  // Điểm người dùng ghim hoặc chỗ họ nói tên.
  useEffect(() => {
    const instance = map.current;
    if (!instance || home || route || area.type !== "point" || area.from === "place" || area.from === "centre" || (area.from === "me" && me)) return;
    // Ghim đỏ, khác hẳn hình người màu xanh của vị trí bạn.
    const holder = pinMark();
    const marker = new Marker({ element: holder, anchor: "bottom" }).setLngLat([area.at.lng, area.at.lat]).addTo(instance);
    holder.setAttribute("aria-label", area.label);
    return () => {
      marker.remove();
    };
  }, [area, me, home, route]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !me) return;
    const dot = el("span", "z-40 block");
    // Chấm xanh viền trắng có quầng, khác hẳn ghim đỏ.
    dot.append(el("span", "me-dot block size-[18px] rounded-full border-[3px] border-white bg-[#2A6FF0] shadow-md"));
    const marker = new Marker({ element: dot }).setLngLat([me.lng, me.lat]).addTo(instance);
    dot.setAttribute("aria-label", "Vị trí của bạn");
    return () => {
      marker.remove();
    };
  }, [me]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const drawn = honoured.map((row) => {
      const element = honourElement(row);
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        latest.current.onSelect(row.id);
      });
      const marker = new Marker({ element }).setLngLat([row.lng, row.lat]).addTo(instance);
      element.setAttribute("aria-label", `${row.name}, ${KINDS[row.kind].label} được vinh danh`);
      element.removeAttribute("role");
      return marker;
    });
    return () => drawn.forEach((marker) => marker.remove());
  }, [honoured]);

  useEffect(() => {
    if (!focus || !map.current) return;
    map.current.easeTo({ center: [focus.lng, focus.lat], zoom: 17, padding: latest.current.padding, duration: 400 });
  }, [focus]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !pending) return;
    // Chỉ điểm người dùng vừa thả mới có chuyển động cắm biển; lớp ngoài để MapLibre đặt vị trí.
    const holder = pinMark();
    const marker = new Marker({ element: holder, anchor: "bottom" }).setLngLat([pending.lng, pending.lat]).addTo(instance);
    holder.setAttribute("aria-label", "Điểm vừa ghim");
    // Đưa điểm lên phần trên màn hình, chỗ hộp chọn bán kính không che.
    instance.setPadding(NO_PADDING);
    instance.easeTo({ center: [pending.lng, pending.lat], zoom: Math.max(instance.getZoom(), 15.5), offset: [0, -instance.getContainer().clientHeight * 0.17], duration: 400 });
    return () => {
      marker.remove();
    };
  }, [pending]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const byId = new Map(rows.map((r) => [r.id, r]));
    const pins = layoutPins(
      rows.map((r) => {
        const { x, y } = instance.project([r.lng, r.lat]);
        return { id: r.id, rank: r.rank, x, y, big: numbered ? !r.extra : undefined };
      }),
      selectedId,
      me ? instance.project([me.lng, me.lat]) : null,
      !home && !route && area.type === "point" && area.from !== "place" && area.from !== "centre" && !(area.from === "me" && me) ? instance.project([area.at.lng, area.at.lat]) : null,
      instance.getContainer().clientWidth - (covered?.right ?? 0),
      covered?.left ?? 0,
    );
    const keep = new Set(pins.map((p) => p.id));
    for (const [id, { marker }] of markers.current) {
      if (!keep.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }
    for (const pin of pins) {
      const row = byId.get(pin.id)!;
      const selected = pin.id === selectedId;
      const key = [pin.tier, pin.hidden.join(), selected, numbered, row.rank, row.extra, pinReason(row)].join("|");
      if (markers.current.get(pin.id)?.key === key) continue;
      markers.current.get(pin.id)?.marker.remove();
      const element = pinElement(pin, row, selected, numbered);
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        // Đang ghim thì chạm trúng quán vẫn là ghim đúng chỗ đó, không mở quán.
        if (latest.current.placing) return latest.current.onDrop({ lat: row.lat, lng: row.lng });
        if (!pin.hidden.length) return latest.current.onSelect(pin.id);
        const bounds = new LngLatBounds();
        for (const id of [pin.id, ...pin.hidden]) {
          const r = latest.current.rows.find((x) => x.id === id);
          if (r) bounds.extend([r.lng, r.lat]);
        }
        instance.setPadding(NO_PADDING);
        const camera = instance.cameraForBounds(bounds, { padding: latest.current.padding });
        // Mỗi lần chạm phải phóng thêm rõ rệt, kể cả khi lề màn nhỏ làm khung tính ra quá xa.
        const now = instance.getZoom();
        instance.easeTo({
          // Không dùng camera.center: nó đã bù lề ở mức zoom khác, cộng thêm padding là lệch hai lần.
          center: bounds.getCenter(),
          zoom: Math.min(19, Math.max(now + 1.5, Math.min(camera?.zoom ?? 0, now + 3))),
          padding: latest.current.padding,
        });
      });
      const label = element.getAttribute("aria-label")!;
      const marker = new Marker({ element, anchor: "center" }).setLngLat([row.lng, row.lat]).addTo(instance);
      // MapLibre ghi đè nhãn và role; trả lại nhãn có tên quán.
      element.setAttribute("aria-label", label);
      element.removeAttribute("role");
      markers.current.set(pin.id, { marker, key });
    }
  }, [rows, selectedId, numbered, me, view, area, home, route, covered?.left, covered?.right]);

  useEffect(() => {
    const instance = map.current;
    const { rows, area, frame, padding, fitRows, route, selectedId, going, me } = latest.current;
    if (!instance) return;
    if (going) {
      const trip = new LngLatBounds([going.lng, going.lat], [going.lng, going.lat]);
      if (me) trip.extend([me.lng, me.lat]);
      instance.setPadding(NO_PADDING);
      instance.fitBounds(trip, { padding, maxZoom: 16, duration: 500 });
      return;
    }
    // Đang xem một quán thì sheet đổi cỡ không được kéo khung nhìn ra khỏi quán đó.
    const chosen = route ? undefined : rows.find((r) => r.id === selectedId);
    if (chosen) {
      instance.easeTo({ center: [chosen.lng, chosen.lat], zoom: Math.max(instance.getZoom(), 16), padding, duration: 500 });
      return;
    }
    const bounds = new LngLatBounds();
    // Không có gợi ý nào thì chỉ còn quán tham khảo: giữ khung theo vùng đang xem.
    const fitted = fitRows ? rows.filter((r) => !r.extra) : [];
    if (route) route.forEach((c) => bounds.extend(c));
    else if (fitted.length) fitted.forEach((r) => bounds.extend([r.lng, r.lat]));
    else {
      const circle = frame ?? circleOf(area);
      circleRing(circle, circle.radius, 16).forEach((c) => bounds.extend(c));
    }
    // easeTo trước đó để lại lề trong bản đồ; không xoá thì lề bị cộng dồn.
    instance.setPadding(NO_PADDING);
    instance.fitBounds(bounds, { padding, maxZoom: 16.5, duration: 500 });
  }, [fitKey]);

  useEffect(() => {
    const instance = map.current;
    const { rows, padding } = latest.current;
    const row = rows.find((r) => r.id === selectedId);
    if (!instance || !row) return;
    instance.easeTo({
      center: [row.lng, row.lat],
      zoom: Math.max(instance.getZoom(), 16),
      padding,
      duration: 500,
    });
  }, [selectedId]);

  useEffect(() => {
    if (map.current) map.current.getCanvas().style.cursor = placing ? "crosshair" : "";
  }, [placing]);

  return (
    <>
      <div ref={container} className="h-full w-full" />
      {/* Mẫu biểu tượng để chép vào ghim dựng bằng DOM. */}
      <div ref={icons} hidden>
        <span data-kind="pin">
          <MapPin aria-hidden strokeWidth={1.6} className="size-9 shrink-0 fill-food stroke-white drop-shadow-[0_3px_4px_rgb(8_16_36/0.5)]" />
        </span>
      </div>
    </>
  );
}
