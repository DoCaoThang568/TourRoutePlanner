"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { Loader2, MapPinPlus, X } from "lucide-react";
import { DEFAULT_CENTER, DEFAULT_ZOOM, ROUTE_COLORS } from "@/lib/constants";
import type { PlaceSearchResult, RouteResult, Stop } from "@/types/trip";

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY?.trim();

function getMapStyleUrl(darkMode: boolean): string {
  if (MAPTILER_KEY) {
    const styleName = darkMode ? "streets-v2-dark" : "outdoor-v2";
    return `https://api.maptiler.com/maps/${styleName}/style.json?key=${encodeURIComponent(MAPTILER_KEY)}`;
  }
  return darkMode
    ? "https://tiles.openfreemap.org/styles/dark"
    : "https://tiles.openfreemap.org/styles/liberty";
}

interface MapCanvasProps {
  stops: Stop[];
  route: RouteResult | undefined;
  activeDayLabel: string;
  darkMode: boolean;
  selectedStopId: string | null;
  flyIndex: number | null;
  fitSignal: number;
  onSelectStop: (stopId: string) => void;
  onAddPlace: (place: PlaceSearchResult) => void;
}

const ROUTE_SOURCE_ID = "trp-route-source";
const ROUTE_CASING_LAYER_ID = "trp-route-casing";
const ROUTE_LINE_LAYER_ID = "trp-route-line";

export default function MapCanvas({
  stops,
  route,
  activeDayLabel,
  darkMode,
  selectedStopId,
  flyIndex,
  fitSignal,
  onSelectStop,
  onAddPlace,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const markerElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const styleRef = useRef<boolean>(darkMode);
  const [mapReady, setMapReady] = useState(false);

  const [clickedPreview, setClickedPreview] = useState<PlaceSearchResult | null>(null);
  const [reverseLoading, setReverseLoading] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getMapStyleUrl(darkMode),
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");

    map.on("load", () => {
      setMapReady(true);
    });

    map.on("click", async (ev) => {
      // Ignore clicks directly on custom markers
      const target = ev.originalEvent.target as HTMLElement | null;
      if (target?.closest(".trp-marker")) return;

      const { lat, lng } = ev.lngLat;
      setReverseLoading(true);
      setReverseError(null);
      setClickedPreview(null);

      try {
        const res = await fetch(
          `/api/reverse?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`,
        );
        const data = (await res.json()) as {
          result?: PlaceSearchResult;
          error?: string;
        };
        if (!res.ok || !data.result) {
          setReverseError(data.error || "Không tra được địa chỉ tại điểm này.");
        } else {
          setClickedPreview(data.result);
        }
      } catch {
        setReverseError("Lỗi kết nối khi tra địa chỉ.");
      } finally {
        setReverseLoading(false);
      }
    });

    mapRef.current = map;
    styleRef.current = darkMode;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch vector style cleanly when darkMode toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRef.current === darkMode) return;
    styleRef.current = darkMode;
    setMapReady(false);
    map.setStyle(getMapStyleUrl(darkMode));
    map.once("style.load", () => {
      setMapReady(true);
    });
  }, [darkMode]);

  // Draw / update colored route legs
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const features =
      route?.legs
        .filter((leg) => leg.coordinates.length >= 2)
        .map((leg, idx) => ({
          type: "Feature" as const,
          properties: {
            color: ROUTE_COLORS[idx % ROUTE_COLORS.length]!,
            legIndex: idx,
          },
          geometry: {
            type: "LineString" as const,
            coordinates: leg.coordinates,
          },
        })) ?? [];

    const data: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features,
    };

    const existingSource = map.getSource(ROUTE_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;

    if (existingSource) {
      existingSource.setData(data);
    } else {
      map.addSource(ROUTE_SOURCE_ID, { type: "geojson", data });
      map.addLayer({
        id: ROUTE_CASING_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": darkMode ? "#0f172a" : "#ffffff",
          "line-width": 9,
          "line-opacity": 0.9,
        },
      });
      map.addLayer({
        id: ROUTE_LINE_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 5,
          "line-opacity": 0.95,
        },
      });
    }
  }, [route, mapReady, darkMode]);

  // Render numbered DOM markers synced with stop list (do not recreate on selection changes so popups stay open)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    markerElsRef.current.clear();

    stops.forEach((stop, index) => {
      const color = ROUTE_COLORS[Math.min(index, Math.max(0, stops.length - 1)) % ROUTE_COLORS.length]!;

      const el = document.createElement("button");
      el.type = "button";
      el.className = "trp-marker relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow-md transition-transform focus:outline-none focus:ring-2 focus:ring-offset-2";
      el.style.backgroundColor = color;
      el.style.transform = "scale(1)";
      el.style.zIndex = "10";
      el.textContent = String(index + 1);
      el.setAttribute("aria-label", `Điểm ${index + 1}: ${stop.name}`);

      if (stop.approxLocation) {
        const dot = document.createElement("span");
        dot.className = "absolute -top-1 -right-1 h-3 w-3 rounded-full border border-white bg-amber-500";
        dot.title = "Vị trí ước tính — cần kiểm tra";
        el.appendChild(dot);
      }

      const popupEl = document.createElement("div");
      popupEl.className = "max-w-[220px] text-xs leading-snug text-fg";
      const titleEl = document.createElement("div");
      titleEl.className = "font-semibold";
      titleEl.textContent = `${index + 1}. ${stop.name}`;
      popupEl.appendChild(titleEl);
      if (stop.address) {
        const addrEl = document.createElement("div");
        addrEl.className = "mt-0.5 text-fg-muted";
        addrEl.textContent = stop.address;
        popupEl.appendChild(addrEl);
      }

      const popup = new maplibregl.Popup({ offset: 18, closeButton: false }).setDOMContent(popupEl);
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([stop.lng, stop.lat])
        .setPopup(popup)
        .addTo(map);

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        marker.togglePopup();
        onSelectStop(stop.id);
      });

      markerElsRef.current.set(stop.id, el);
      markersRef.current.push(marker);
    });
  }, [stops, onSelectStop]);

  // Update active marker emphasis in-place so open popups are preserved
  useEffect(() => {
    for (const [id, el] of markerElsRef.current.entries()) {
      const isSelected = id === selectedStopId;
      el.style.transform = isSelected ? "scale(1.25)" : "scale(1)";
      el.style.zIndex = isSelected ? "20" : "10";
    }
  }, [selectedStopId, stops]);

  // Fit bounds when route changes or explicit fitSignal fires
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (flyIndex !== null) return;

    const bounds = new maplibregl.LngLatBounds();
    let hasPoints = false;

    if (route && route.legs.length > 0) {
      for (const leg of route.legs) {
        for (const [lng, lat] of leg.coordinates) {
          bounds.extend([lng, lat]);
          hasPoints = true;
        }
      }
    }
    for (const stop of stops) {
      bounds.extend([stop.lng, stop.lat]);
      hasPoints = true;
    }

    if (hasPoints) {
      const isNarrow = window.innerWidth < 640;
      map.fitBounds(bounds, {
        padding: isNarrow
          ? { top: 60, right: 36, bottom: 72, left: 36 }
          : { top: 64, right: 64, bottom: 90, left: 64 },
        maxZoom: 15.5,
        duration: 700,
      });
    }
  }, [route, fitSignal, mapReady, stops, flyIndex]);

  // Fly camera to selected stop (gentle) or active Fly-Through index (3D tilt)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (flyIndex !== null && stops[flyIndex]) {
      const target = stops[flyIndex]!;
      map.flyTo({
        center: [target.lng, target.lat],
        zoom: 15.5,
        pitch: 50,
        bearing: (flyIndex * 35) % 360,
        duration: 1400,
        essential: true,
      });
      return;
    }

    if (selectedStopId) {
      const stop = stops.find((s) => s.id === selectedStopId);
      if (stop) {
        map.flyTo({
          center: [stop.lng, stop.lat],
          zoom: Math.max(map.getZoom(), 14.5),
          pitch: 0,
          duration: 650,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStopId, flyIndex, mapReady]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />

      {/* Reverse-geocode click preview card */}
      {(reverseLoading || clickedPreview || reverseError) && (
        <div className="no-print absolute bottom-6 left-1/2 z-30 w-[min(92vw,380px)] -translate-x-1/2 rounded-2xl border border-border bg-surface p-3.5 shadow-xl">
          <button
            type="button"
            onClick={() => {
              setClickedPreview(null);
              setReverseError(null);
            }}
            aria-label="Đóng thẻ địa điểm"
            className="absolute top-2.5 right-2.5 cursor-pointer rounded-full p-1 text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>

          {reverseLoading && (
            <div className="flex items-center gap-2 py-1 text-sm text-fg-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              Đang tra cứu địa chỉ tại vị trí vừa bấm...
            </div>
          )}

          {reverseError && (
            <p className="pr-6 text-sm text-danger">{reverseError}</p>
          )}

          {clickedPreview && (
            <div className="pr-6">
              <p className="text-sm font-semibold text-fg">{clickedPreview.name}</p>
              <p className="mt-0.5 text-xs text-fg-muted">{clickedPreview.address}</p>
              <button
                type="button"
                onClick={() => {
                  onAddPlace(clickedPreview);
                  setClickedPreview(null);
                }}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-fg transition-colors hover:bg-primary-hover"
              >
                <MapPinPlus className="h-3.5 w-3.5" />
                Thêm vào {activeDayLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
