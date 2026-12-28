"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  List,
  Map as MapIcon,
  Maximize2,
  Navigation,
  Play,
  Square,
} from "lucide-react";
import DirectionsDrawer from "@/components/DirectionsDrawer";
import Sidebar from "@/components/Sidebar";
import { SAMPLE_TOURS } from "@/lib/sample-tours";
import { useTripStore } from "@/store/useTripStore";

// Load MapLibre client-side only (no SSR window access)
const MapCanvas = dynamic(() => import("@/components/MapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-bg text-sm text-fg-muted">
      Đang khởi tạo bản đồ vector...
    </div>
  ),
});

interface WorkbenchProps {
  onOpenSamples?: () => void;
  onOpenAi?: () => void;
  onOpenShare?: () => void;
}

export default function Workbench({
  onOpenSamples = () => {},
  onOpenAi = () => {},
  onOpenShare = () => {},
}: WorkbenchProps) {
  const {
    trip,
    activeDayId,
    darkMode,
    dayRoutes,
    selectedStopId,
    flyIndex,
    directionsOpen,
    addStop,
    loadTrip,
    calculateDayRoute,
    setSelectedStopId,
    setFlyIndex,
    setDirectionsOpen,
  } = useTripStore();

  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [fitSignal, setFitSignal] = useState(0);

  const activeDay = trip.days.find((d) => d.id === activeDayId) ?? trip.days[0]!;
  const activeRoute = dayRoutes[activeDay.id];

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  // Auto-advance Fly-Through camera every 2.8 seconds when active
  useEffect(() => {
    if (flyIndex === null || activeDay.stops.length === 0) return;
    const timer = setTimeout(() => {
      if (flyIndex + 1 < activeDay.stops.length) {
        setFlyIndex(flyIndex + 1);
      } else {
        setFlyIndex(null);
      }
    }, 2800);
    return () => clearTimeout(timer);
  }, [flyIndex, activeDay.stops.length, setFlyIndex]);

  function handleLoadQuickSample() {
    const sample = SAMPLE_TOURS[0]!;
    loadTrip(structuredClone(sample.trip));
    void calculateDayRoute(sample.trip.days[0]!.id);
  }

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-bg lg:flex-row">
      {/* Sidebar (Desktop always visible; Mobile toggled via bottom bar) */}
      <div
        className={`h-full w-full shrink-0 lg:block lg:w-[420px] ${
          mobileView === "list" ? "block" : "hidden"
        }`}
      >
        <Sidebar
          onOpenSamples={onOpenSamples}
          onOpenAi={onOpenAi}
          onOpenShare={onOpenShare}
          onLoadQuickSample={handleLoadQuickSample}
        />
      </div>

      {/* Map canvas */}
      <main
        className={`relative min-h-0 flex-1 lg:block ${
          mobileView === "map" ? "block" : "hidden"
        }`}
      >
        <MapCanvas
          stops={activeDay.stops}
          route={activeRoute}
          activeDayLabel={activeDay.label}
          darkMode={darkMode}
          selectedStopId={selectedStopId}
          flyIndex={flyIndex}
          fitSignal={fitSignal}
          onSelectStop={(id) => setSelectedStopId(id)}
          onAddPlace={(p) =>
            addStop({
              name: p.name,
              address: p.address,
              lat: p.lat,
              lng: p.lng,
              stayMinutes: 60,
              costVnd: 0,
              category: "sightseeing",
              note: "",
              placeId: p.placeId,
            })
          }
        />

        {/* Floating map controls */}
        <div className="no-print absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              disabled={activeDay.stops.length === 0}
              onClick={() => {
                if (flyIndex !== null) {
                  setFlyIndex(null);
                  setFitSignal((n) => n + 1);
                } else {
                  setFlyIndex(0);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs font-semibold text-fg shadow-md backdrop-blur transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
            >
              {flyIndex !== null ? (
                <>
                  <Square className="h-3.5 w-3.5 text-primary" />
                  Dừng bay
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-accent" />
                  Xem trước 3D
                </>
              )}
            </button>

            <button
              type="button"
              disabled={activeDay.stops.length === 0}
              onClick={() => {
                setFlyIndex(null);
                setFitSignal((n) => n + 1);
              }}
              title="Thu phóng vừa toàn bộ lộ trình"
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-surface/95 px-2.5 py-2 text-xs font-medium text-fg shadow-md backdrop-blur transition-colors hover:bg-surface disabled:opacity-50"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!activeRoute}
            onClick={() => setDirectionsOpen(!directionsOpen)}
            className={`pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-md backdrop-blur transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              directionsOpen
                ? "border-accent bg-accent text-accent-fg"
                : "border-border bg-surface/95 text-fg hover:bg-surface"
            }`}
          >
            <Navigation className="h-3.5 w-3.5" />
            Chỉ đường
          </button>
        </div>

        {/* Active Fly-Through caption card */}
        {flyIndex !== null && activeDay.stops[flyIndex] && (
          <div className="no-print absolute bottom-6 left-1/2 z-30 flex w-[min(92vw,360px)] -translate-x-1/2 items-center justify-between gap-2 rounded-2xl border border-border bg-surface/95 p-3 shadow-xl backdrop-blur">
            <button
              type="button"
              disabled={flyIndex <= 0}
              onClick={() => setFlyIndex(Math.max(0, flyIndex - 1))}
              aria-label="Điểm trước"
              className="cursor-pointer rounded-lg p-1.5 text-fg hover:bg-surface-muted disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="text-[10px] font-semibold tracking-wider text-accent uppercase">
                Điểm {flyIndex + 1} / {activeDay.stops.length}
              </p>
              <p className="truncate text-sm font-bold text-fg">
                {activeDay.stops[flyIndex]!.name}
              </p>
            </div>
            <button
              type="button"
              disabled={flyIndex >= activeDay.stops.length - 1}
              onClick={() =>
                setFlyIndex(Math.min(activeDay.stops.length - 1, flyIndex + 1))
              }
              aria-label="Điểm tiếp"
              className="cursor-pointer rounded-lg p-1.5 text-fg hover:bg-surface-muted disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <DirectionsDrawer
          open={directionsOpen}
          onClose={() => setDirectionsOpen(false)}
          route={activeRoute}
          stops={activeDay.stops}
        />
      </main>

      {/* Mobile bottom switcher */}
      <nav className="no-print grid shrink-0 grid-cols-2 border-t border-border bg-surface p-1.5 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileView("list")}
          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold ${
            mobileView === "list"
              ? "bg-accent text-accent-fg"
              : "text-fg-muted hover:text-fg"
          }`}
        >
          <List className="h-4 w-4" />
          Lịch trình ({activeDay.stops.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileView("map")}
          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold ${
            mobileView === "map"
              ? "bg-accent text-accent-fg"
              : "text-fg-muted hover:text-fg"
          }`}
        >
          <MapIcon className="h-4 w-4" />
          Bản đồ
        </button>
      </nav>
    </div>
  );
}
