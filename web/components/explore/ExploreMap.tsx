"use client";

import { AttributionControl, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import { Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LatLng } from "@/lib/distance";
import { circleOf, type Area, type Row } from "@/lib/explore";
import { circleRing } from "@/lib/geo";
import { layoutPins, type Pin } from "@/lib/pins";
import { KINDS } from "./kinds";

const OVERRIDE = process.env.NEXT_PUBLIC_MAP_STYLE;
const styleFor = (dark: boolean) =>
  OVERRIDE || `https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}`;
const LONG_PRESS_MS = 600;

export type Padding = { top: number; bottom: number; left: number; right: number };
const NO_PADDING: Padding = { top: 0, bottom: 0, left: 0, right: 0 };

type Props = {
  rows: Row[];
  area: Area;
  selectedId: string | null;
  dark: boolean;
  placing: boolean;
  /** Phần bản đồ bị thanh tìm kiếm, sheet và các khung che. */
  padding: Padding;
  /** Tăng lên khi cần đưa khung nhìn về vừa các quán. */
  fitKey: number;
  me: LatLng | null;
  /** Màn đầu: chưa tìm gì thì không vẽ vùng, chỉ quanh chỗ bạn đứng. */
  home: boolean;
  /** Gợi ý có thứ tự thì ghim mang số; xem tự do thì không. */
  numbered: boolean;
  /** Tuyến đang chỉ đường, dạng [kinh độ, vĩ độ]. */
  route: [number, number][] | null;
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

function pinElement(pin: Pin, row: Row, selected: boolean, numbered: boolean, icon: Node, star: Node) {
  const kind = KINDS[row.kind];
  const button = el("button", "block cursor-pointer") as HTMLButtonElement;
  button.type = "button";
  button.style.zIndex = String(selected ? 30 : 20 - Math.min(row.rank, 19));
  const plate = el(
    "span",
    `enamel relative flex items-center gap-1.5 ${kind.plate} ${
      selected ? "outline-3 outline-offset-1 outline-foreground" : ""
    } ${pin.tier === "sign" ? "h-11 max-w-[156px] px-2" : "h-9 min-w-11 justify-center gap-0.5! px-1.5"}`,
  );
  const rating = row.rating === null ? null : row.rating.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  const rank = numbered ? el("span", "font-heading text-xl leading-none font-bold", String(row.rank)) : null;
  // Loại quán luôn có biểu tượng, không chỉ dựa vào màu.
  const mark = el("span", pin.tier === "sign" ? "flex shrink-0 flex-col items-center" : "contents");
  if (rank) mark.append(rank);
  mark.append(icon);
  plate.append(mark);
  const note = rating ? `${rating} (${row.reviews})` : row.sources ? `${row.sources} nguồn nhắc` : kind.label;
  if (pin.tier === "sign") {
    const words = el("span", "flex min-w-0 flex-col items-start");
    const line = el("span", "flex items-center gap-1 text-sm leading-tight font-medium");
    if (rating) line.append(star.cloneNode(true));
    line.append(note);
    words.append(el("span", "font-heading max-w-full truncate text-[15px] leading-tight font-semibold", row.name), line);
    plate.append(words);
  } else if (rating) {
    plate.append(star.cloneNode(true), el("span", "font-heading text-base leading-none font-bold", rating));
  }
  if (pin.hidden.length) {
    plate.append(
      el(
        "span",
        "absolute -top-2.5 -right-2.5 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white bg-foreground px-1 text-xs font-bold text-background",
        `+${pin.hidden.length}`,
      ),
    );
  }
  const stem = el("span", "mx-auto block h-2 w-0.5 bg-foreground");
  button.append(plate, stem);
  button.setAttribute(
    "aria-label",
    pin.hidden.length
      ? `${row.name} và ${pin.hidden.length} quán sát bên, chạm để phóng to`
      : [numbered && `Gợi ý ${row.rank}`, row.name, kind.label, rating && `${rating} sao, ${row.reviews} đánh giá`].filter(Boolean).join(", "),
  );
  return button;
}

// Nền tối gốc gần như đen, khó đọc: tô lại theo tông xanh của app.
const NIGHT = { land: "#131F3D", water: "#0B3A66", green: "#173A35", road: "#46598C", minor: "#31416E", label: "#D5DEF5" };

/** Tên đường, tên khu lấy tên tại chỗ (tiếng Việt) thay vì bản tiếng Anh của nền bản đồ. */
function restyle(instance: MapLibre, dark: boolean) {
  for (const layer of instance.getStyle().layers) {
    const id = layer.id;
    if (layer.type === "symbol") {
      const field = JSON.stringify(layer.layout?.["text-field"] ?? "");
      if (!field.includes("name")) continue;
      instance.setLayoutProperty(id, "text-field", ["coalesce", ["get", "name:vi"], ["get", "name"]]);
      if (dark) {
        instance.setPaintProperty(id, "text-color", NIGHT.label);
        instance.setPaintProperty(id, "text-halo-color", NIGHT.land);
        instance.setPaintProperty(id, "text-halo-width", 1.5);
      }
    } else if (!dark) continue;
    else if (layer.type === "background") instance.setPaintProperty(id, "background-color", NIGHT.land);
    else if (layer.type === "fill") {
      const color = id.includes("water") ? NIGHT.water : /park|wood/.test(id) ? NIGHT.green : null;
      if (color) instance.setPaintProperty(id, "fill-color", color);
      else if (/building|residential/.test(id)) instance.setPaintProperty(id, "fill-color", "#1B2950");
    } else if (layer.type === "line" && /highway|road/.test(id)) {
      instance.setPaintProperty(id, "line-color", /major|motorway/.test(id) ? NIGHT.road : NIGHT.minor);
    }
  }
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
    instance.addControl(new AttributionControl({ compact: narrow }), narrow ? "top-left" : "bottom-left");
    map.current = instance;
    const bump = () => setView((v) => v + 1);
    instance.on("moveend", bump);
    instance.on("styledata", () => {
      // Đổi style là mất lớp tự thêm, nên thêm lại vòng bán kính.
      if (instance.isStyleLoaded() && !instance.getSource("radius")) bump();
    });
    instance.on("load", bump);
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

  const { rows, area, selectedId, dark, placing, fitKey, me, pending, home, numbered, route, focus } = props;

  const firstDark = useRef(dark);
  useEffect(() => {
    if (firstDark.current === dark) return;
    firstDark.current = dark;
    map.current?.setStyle(styleFor(dark));
  }, [dark]);

  // Vòng bán kính chỉ vẽ khi người dùng đã chọn điểm và bán kính.
  useEffect(() => {
    const instance = map.current;
    if (!instance?.isStyleLoaded()) return;
    const data = {
      type: "FeatureCollection" as const,
      features:
        area.type === "point" && !home && !route
          ? [
              {
                type: "Feature" as const,
                properties: {},
                geometry: { type: "LineString" as const, coordinates: circleRing(area.at, area.radius) },
              },
            ]
          : [],
    };
    const line = {
      type: "FeatureCollection" as const,
      features: route ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: route } }] : [],
    };
    const source = instance.getSource<GeoJSONSource>("radius");
    if (source) {
      source.setData(data);
      instance.getSource<GeoJSONSource>("route")?.setData(line);
    } else {
      restyle(instance, latest.current.dark); // chạy một lần cho mỗi style
      instance.addSource("radius", { type: "geojson", data });
      instance.addLayer({
        id: "radius",
        type: "line",
        source: "radius",
        paint: { "line-color": dark ? "#FFC72C" : "#12469B", "line-width": 2, "line-dasharray": [2, 2] },
      });
      instance.addSource("route", { type: "geojson", data: line });
      const round = { "line-cap": "round" as const, "line-join": "round" as const };
      instance.addLayer({ id: "route-edge", type: "line", source: "route", layout: round, paint: { "line-color": dark ? "#0E1730" : "#FFFFFF", "line-width": 10 } });
      instance.addLayer({ id: "route", type: "line", source: "route", layout: round, paint: { "line-color": dark ? "#FFC72C" : "#12469B", "line-width": 6 } });
    }
  }, [area, dark, view, home, route]);

  // Điểm người dùng ghim hoặc chỗ họ nói tên.
  useEffect(() => {
    const instance = map.current;
    if (!instance || home || route || area.type !== "point" || (area.from === "me" && me)) return;
    // Lớp ngoài để MapLibre đặt vị trí, lớp trong chạy chuyển động cắm biển.
    const dot = el("span", "z-40 block");
    dot.append(el("span", "pin-plant block size-6 rounded-full border-4 border-white bg-primary shadow-lg outline-2 outline-foreground"));
    dot.setAttribute("aria-label", area.label);
    const marker = new Marker({ element: dot }).setLngLat([area.at.lng, area.at.lat]).addTo(instance);
    return () => {
      marker.remove();
    };
  }, [area, me, home, route]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !me) return;
    const dot = el("span", "z-40 block");
    dot.append(el("span", "me-dot block size-5 rounded-full border-[3px] border-white bg-[#2A7BFF] shadow-lg"));
    const marker = new Marker({ element: dot }).setLngLat([me.lng, me.lat]).addTo(instance);
    dot.setAttribute("aria-label", "Vị trí của bạn");
    return () => {
      marker.remove();
    };
  }, [me]);

  useEffect(() => {
    if (!focus || !map.current) return;
    map.current.easeTo({ center: [focus.lng, focus.lat], zoom: 17, padding: latest.current.padding, duration: 400 });
  }, [focus]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !pending) return;
    // Chỉ điểm người dùng vừa thả mới có chuyển động cắm biển; lớp ngoài để MapLibre đặt vị trí.
    const holder = el("span", "z-40 block");
    const plate = el("span", "pin-plant block");
    plate.append(el("span", "enamel font-heading block bg-primary px-3 py-1.5 text-base font-bold text-white", "Ghim ở đây"), el("span", "mx-auto block h-3 w-1 bg-foreground"));
    holder.append(plate);
    const marker = new Marker({ element: holder, anchor: "bottom" }).setLngLat([pending.lng, pending.lat]).addTo(instance);
    // Đưa điểm lên phần trên màn hình, chỗ hộp chọn bán kính không che.
    instance.setPadding(NO_PADDING);
    instance.easeTo({ center: [pending.lng, pending.lat], offset: [0, -instance.getContainer().clientHeight * 0.17], duration: 300 });
    return () => {
      marker.remove();
    };
  }, [pending]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const byId = new Map(rows.map((r) => [r.id, r]));
    const pins = layoutPins(
      rows.map((r) => ({ id: r.id, rank: r.rank, ...instance.project([r.lng, r.lat]) })),
      selectedId,
      me ? instance.project([me.lng, me.lat]) : null,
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
      const key = [pin.tier, pin.hidden.join(), selected, numbered, row.rank, row.rating, row.reviews].join("|");
      if (markers.current.get(pin.id)?.key === key) continue;
      markers.current.get(pin.id)?.marker.remove();
      const icon = icons.current!.querySelector(`[data-kind="${row.kind}"] svg`)!.cloneNode(true);
      const star = icons.current!.querySelector('[data-kind="star"] svg')!;
      const element = pinElement(pin, row, selected, numbered, icon, star);
      element.addEventListener("click", (event) => {
        event.stopPropagation();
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
      const marker = new Marker({ element, anchor: "bottom" }).setLngLat([row.lng, row.lat]).addTo(instance);
      // MapLibre ghi đè nhãn và role; trả lại nhãn có tên quán.
      element.setAttribute("aria-label", label);
      element.removeAttribute("role");
      markers.current.set(pin.id, { marker, key });
    }
  }, [rows, selectedId, numbered, me, view]);

  useEffect(() => {
    const instance = map.current;
    const { rows, area, padding, fitRows, home, me, route, selectedId } = latest.current;
    if (!instance) return;
    // Đang xem một quán thì sheet đổi cỡ không được kéo khung nhìn ra khỏi quán đó.
    const chosen = route ? undefined : rows.find((r) => r.id === selectedId);
    if (chosen) {
      instance.easeTo({ center: [chosen.lng, chosen.lat], zoom: Math.max(instance.getZoom(), 16), padding, duration: 500 });
      return;
    }
    const bounds = new LngLatBounds();
    if (route) route.forEach((c) => bounds.extend(c));
    else if (fitRows && rows.length) rows.forEach((r) => bounds.extend([r.lng, r.lat]));
    else {
      const circle = home && me ? { ...me, radius: 800 } : circleOf(area);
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
        {Object.entries(KINDS).map(([kind, { icon: Icon }]) => (
          <span key={kind} data-kind={kind}>
            <Icon aria-hidden className="size-3.5 shrink-0" />
          </span>
        ))}
        <span data-kind="star">
          <Star aria-hidden className="size-3 shrink-0 fill-current" />
        </span>
      </div>
    </>
  );
}
