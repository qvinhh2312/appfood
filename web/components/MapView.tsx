"use client";

import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibre,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type MapGeoJSONFeature,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES, type Place } from "@/lib/api";
import { circleRing, type Area, type LatLng } from "@/lib/geo";

const STYLE =
  process.env.NEXT_PUBLIC_MAP_STYLE || "https://tiles.openfreemap.org/styles/liberty";
// Font số trên cụm điểm phải có trong style (đúng với OpenFreeMap).
const CLUSTER_FONT = ["Noto Sans Regular"];
const LONG_PRESS_MS = 600;

const WORLD: [number, number][] = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
];

function areaData(area: Area) {
  const ring = circleRing(area, area.radius);
  return {
    mask: {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "Polygon" as const, coordinates: [WORLD, ring] },
    },
    outline: {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: ring },
    },
  };
}

function placeData(places: Place[]) {
  return {
    type: "FeatureCollection" as const,
    features: places.map((p) => ({
      type: "Feature" as const,
      properties: { id: p.id, color: CATEGORIES[p.category].color },
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
    })),
  };
}

type Props = {
  area: Area;
  places: Place[];
  selected: Place | null;
  /** Tăng lên khi cần đưa khung nhìn về vừa vòng tròn. */
  fitKey: number;
  /** Phần màn hình bị ngăn kéo che ở đáy (px). */
  bottomInset: number;
  placing: boolean;
  onPin: (at: LatLng) => void;
  onSelect: (id: string) => void;
};

export default function MapView(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const marker = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef(props);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    setWorkerUrl(new URL("/maplibre/maplibre-gl-worker.mjs", location.origin).href);
    const { area } = latest.current;
    const instance = new MapLibre({
      container: container.current!,
      style: STYLE,
      center: [area.lng, area.lat],
      zoom: 13,
      attributionControl: false,
    });
    instance.addControl(new AttributionControl({ compact: true }), "top-left");
    map.current = instance;

    const pin = new Marker({ draggable: true, color: "#dc2626" })
      .setLngLat([area.lng, area.lat])
      .addTo(instance);
    pin.on("drag", () => latest.current.onPin(pin.getLngLat()));
    marker.current = pin;

    instance.on("load", () => {
      const data = areaData(latest.current.area);
      instance.addSource("mask", { type: "geojson", data: data.mask });
      instance.addSource("outline", { type: "geojson", data: data.outline });
      instance.addSource("places", {
        type: "geojson",
        data: placeData([]),
        cluster: true,
        clusterRadius: 45,
        clusterMaxZoom: 15,
      });
      instance.addLayer({
        id: "mask",
        type: "fill",
        source: "mask",
        paint: { "fill-color": "#171717", "fill-opacity": 0.28 },
      });
      instance.addLayer({
        id: "outline",
        type: "line",
        source: "outline",
        paint: { "line-color": "#ea580c", "line-width": 2 },
      });
      instance.addLayer({
        id: "clusters",
        type: "circle",
        source: "places",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#404040",
          "circle-radius": ["step", ["get", "point_count"], 15, 10, 19, 50, 24],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });
      instance.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "places",
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-font": CLUSTER_FONT,
          "text-size": 12,
        },
        paint: { "text-color": "#ffffff" },
      });
      instance.addLayer({
        id: "points",
        type: "circle",
        source: "places",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": 7,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });
      instance.addSource("selected", { type: "geojson", data: placeData([]) });
      instance.addLayer({
        id: "selected",
        type: "circle",
        source: "selected",
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": 11,
          "circle-stroke-width": 4,
          "circle-stroke-color": "#facc15",
        },
      });
      setReady(true);
    });

    instance.on("click", async (event) => {
      if (latest.current.placing) {
        latest.current.onPin(event.lngLat);
        return;
      }
      if (!instance.getLayer("points")) return;
      const [feature]: MapGeoJSONFeature[] = instance.queryRenderedFeatures(event.point, {
        layers: ["selected", "points", "clusters"],
      });
      if (!feature) return;
      if (feature.properties.cluster_id !== undefined) {
        const source = instance.getSource<GeoJSONSource>("places")!;
        const zoom = await source.getClusterExpansionZoom(feature.properties.cluster_id);
        if (feature.geometry.type === "Point") {
          instance.easeTo({ center: feature.geometry.coordinates as [number, number], zoom });
        }
      } else {
        latest.current.onSelect(feature.properties.id);
      }
    });

    // Chạm giữ để ghim (điện thoại); chuột phải trên máy tính.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => clearTimeout(timer);
    instance.on("touchstart", (event) => {
      cancel();
      if (event.points.length !== 1) return;
      timer = setTimeout(() => latest.current.onPin(event.lngLat), LONG_PRESS_MS);
    });
    for (const type of ["touchend", "touchcancel", "movestart", "zoomstart"] as const) {
      instance.on(type, cancel);
    }
    instance.on("contextmenu", (event) => latest.current.onPin(event.lngLat));

    return () => {
      cancel();
      instance.remove();
      map.current = null;
    };
  }, []);

  const { area, places, selected, fitKey, placing } = props;

  useEffect(() => {
    marker.current?.setLngLat([area.lng, area.lat]);
    if (!ready || !map.current) return;
    const data = areaData(area);
    map.current.getSource<GeoJSONSource>("mask")!.setData(data.mask);
    map.current.getSource<GeoJSONSource>("outline")!.setData(data.outline);
  }, [area, ready]);

  useEffect(() => {
    if (!ready || !map.current) return;
    map.current.getSource<GeoJSONSource>("places")!.setData(placeData(places));
  }, [places, ready]);

  useEffect(() => {
    if (!ready || !map.current) return;
    map.current
      .getSource<GeoJSONSource>("selected")!
      .setData(placeData(selected ? [selected] : []));
    if (selected) {
      map.current.easeTo({
        center: [selected.lng, selected.lat],
        zoom: Math.max(map.current.getZoom(), 16),
        padding: { top: 0, left: 0, right: 0, bottom: latest.current.bottomInset },
      });
    }
  }, [selected, ready]);

  useEffect(() => {
    if (!map.current) return;
    const { area, bottomInset } = latest.current;
    const bounds = new LngLatBounds();
    circleRing(area, area.radius, 16).forEach((c) => bounds.extend(c));
    const mobile = window.innerWidth < 768;
    map.current.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    map.current.fitBounds(bounds, {
      padding: { top: mobile ? 130 : 30, left: 20, right: 20, bottom: bottomInset + 30 },
      duration: 600,
    });
  }, [fitKey]);

  useEffect(() => {
    if (map.current) map.current.getCanvas().style.cursor = placing ? "crosshair" : "";
  }, [placing]);

  return <div ref={container} className="h-full w-full" />;
}
