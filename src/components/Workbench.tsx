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
import AiPlannerModal from "@/components/AiPlannerModal";
import DirectionsDrawer from "@/components/DirectionsDrawer";
import PrintSheet from "@/components/PrintSheet";
import SampleToursModal from "@/components/SampleToursModal";
import ShareExportModal from "@/components/ShareExportModal";
import Sidebar from "@/components/Sidebar";
import { SAMPLE_TOURS, type SampleTour } from "@/lib/sample-tours";
import { decodeTripFromFragment } from "@/lib/share-codec";
import { useTripStore } from "@/store/useTripStore";
import type { Trip } from "@/types/trip";

const MapCanvas = dynamic(() => import("@/components/MapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-bg text-sm text-fg-muted">
      Đang khởi tạo bản đồ vector...
    </div>
  ),
});

export default function Workbench() {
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
    optimizeDay,
    setSelectedStopId,
    setFlyIndex,
    setDirectionsOpen,
  } = useTripStore();

  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [fitSignal, setFitSignal] = useState(0);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [pendingSharedTrip, setPendingSharedTrip] = useState<Trip | null>(null);

  const activeDay = trip.days.find((d) => d.id === activeDayId) ?? trip.days[0]!;
  const activeRoute = dayRoutes[activeDay.id];

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  // Check URL fragment `#trip=` once after hydration (ask before overwriting non-empty local trip)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash || !hash.startsWith("#trip=")) return;

    const decoded = decodeTripFromFragment(hash);
    if (!decoded) return;

    const currentStopsCount = useTripStore
      .getState()
      .trip.days.reduce((sum, d) => sum + d.stops.length, 0);

    if (currentStopsCount === 0) {
      loadTrip(decoded);
      void calculateDayRoute(decoded.days[0]?.id);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      // Queue confirmation modal asynchronously to avoid cascading effect setState warnings
      const timer = setTimeout(() => setPendingSharedTrip(decoded), 0);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-draw cached route automatically after reload when persisted day has >= 2 stops
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window !== "undefined" && window.location.hash.startsWith("#trip=")) {
        return;
      }
      const state = useTripStore.getState();
      const day = state.trip.days.find((d) => d.id === state.activeDayId) ?? state.trip.days[0];
      if (day && day.stops.length >= 2 && !state.dayRoutes[day.id] && !state.routingLoading) {
        void state.calculateDayRoute(day.id);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, []);

  // Auto-advance Fly-Through camera every 2.8 seconds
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

  function handleSelectSample(tour: SampleTour) {
    const cloned = structuredClone(tour.trip);
    loadTrip(cloned);
    void calculateDayRoute(cloned.days[0]?.id);
  }

  function handleLoadQuickSample() {
    handleSelectSample(SAMPLE_TOURS[0]!);
  }

  return (
    <>
      <div className="no-print relative flex h-dvh w-full flex-col overflow-hidden bg-bg lg:flex-row">
        {/* Sidebar */}
        <div
          className={`min-h-0 w-full flex-1 lg:block lg:h-full lg:w-[420px] lg:flex-none ${
            mobileView === "list" ? "block" : "hidden"
          }`}
        >
          <Sidebar
            onOpenSamples={() => setSamplesOpen(true)}
            onOpenAi={() => setAiOpen(true)}
            onOpenShare={() => setShareOpen(true)}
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
            onSelectStop={setSelectedStopId}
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
          <div className="pointer-events-none absolute top-4 right-4 left-4 z-20 flex flex-wrap items-center justify-between gap-2">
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

          {flyIndex !== null && activeDay.stops[flyIndex] && (
            <div className="absolute bottom-6 left-1/2 z-30 flex w-[min(92vw,360px)] -translate-x-1/2 items-center justify-between gap-2 rounded-2xl border border-border bg-surface/95 p-3 shadow-xl backdrop-blur">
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
        <nav className="grid shrink-0 grid-cols-2 border-t border-border bg-surface p-1.5 lg:hidden">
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

      {/* Modals */}
      <SampleToursModal
        open={samplesOpen}
        onClose={() => setSamplesOpen(false)}
        onSelectTour={handleSelectSample}
      />

      <AiPlannerModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onPlanReady={(aiTrip) => {
          loadTrip(aiTrip);
          void optimizeDay(aiTrip.days[0]?.id);
        }}
      />

      <ShareExportModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        trip={trip}
        activeDay={activeDay}
        dayRoutes={dayRoutes}
        onImportTrip={(imported) => {
          loadTrip(imported);
          void calculateDayRoute(imported.days[0]?.id);
        }}
      />

      {/* Overwrite guard when opening a #trip= link with existing local trip */}
      {pendingSharedTrip && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <h2 className="text-base font-bold text-fg">
              Mở lịch trình được chia sẻ?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-fg-muted">
              Bạn đang có lịch trình <strong>&ldquo;{trip.title}&rdquo;</strong> lưu trên trình duyệt. Mở link chia sẻ <strong>&ldquo;{pendingSharedTrip.title}&rdquo;</strong> ({pendingSharedTrip.days.length} ngày) sẽ thay thế lịch trình hiện tại.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingSharedTrip(null);
                  window.history.replaceState(null, "", window.location.pathname + window.location.search);
                }}
                className="cursor-pointer rounded-xl border border-border bg-bg px-3.5 py-2 text-xs font-semibold text-fg hover:bg-surface-muted"
              >
                Giữ lịch hiện tại
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = pendingSharedTrip;
                  setPendingSharedTrip(null);
                  loadTrip(t);
                  void calculateDayRoute(t.days[0]?.id);
                  window.history.replaceState(null, "", window.location.pathname + window.location.search);
                }}
                className="cursor-pointer rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
              >
                Mở lịch chia sẻ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable A4 itinerary */}
      <PrintSheet trip={trip} dayRoutes={dayRoutes} />
    </>
  );
}
