"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  AlertTriangle,
  Bike,
  Car,
  Clock,
  Compass,
  Footprints,
  Loader2,
  Moon,
  Plus,
  Route as RouteIcon,
  Share2,
  Sparkles,
  Sun,
  Trash2,
  Wallet,
} from "lucide-react";
import SearchBar from "@/components/SearchBar";
import StopCard from "@/components/StopCard";
import { TRANSPORT_MODES, TSP_MODES } from "@/lib/constants";
import {
  computeDayTimeline,
  formatDistanceVi,
  formatDurationVi,
  formatMinutesToTime,
  formatVnd,
} from "@/lib/timeline";
import { useTripStore } from "@/store/useTripStore";
import type { TransportMode, TspMode } from "@/types/trip";

const TRANSPORT_ICONS: Record<TransportMode, typeof Bike> = {
  motor_scooter: Bike,
  auto: Car,
  bicycle: Bike,
  pedestrian: Footprints,
};

interface SidebarProps {
  onOpenSamples: () => void;
  onOpenAi: () => void;
  onOpenShare: () => void;
  onLoadQuickSample: () => void;
}

export default function Sidebar({
  onOpenSamples,
  onOpenAi,
  onOpenShare,
  onLoadQuickSample,
}: SidebarProps) {
  const {
    trip,
    activeDayId,
    darkMode,
    dayRoutes,
    selectedStopId,
    routingLoading,
    routingError,
    routingNotice,
    lastTspSummary,
    setTitle,
    setTransportMode,
    setTspMode,
    toggleDarkMode,
    setActiveDay,
    addDay,
    removeDay,
    resetTrip,
    setDayStartTime,
    addStop,
    updateStop,
    removeStop,
    reorderStops,
    moveStopToDay,
    setSelectedStopId,
    optimizeDay,
    calculateDayRoute,
  } = useTripStore();

  const activeDay = trip.days.find((d) => d.id === activeDayId) ?? trip.days[0]!;
  const activeRoute = dayRoutes[activeDay.id];
  const tspSummary = lastTspSummary[activeDay.id];
  const timeline = computeDayTimeline(
    activeDay,
    activeRoute?.legs ?? [],
    activeRoute?.isRoundTrip ?? trip.tspMode === "round_trip",
  );

  const totalTripCost = trip.days.reduce(
    (sum, d) => sum + d.stops.reduce((s2, st) => s2 + (st.costVnd || 0), 0),
    0,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = activeDay.stops.findIndex((s) => s.id === active.id);
    const newIdx = activeDay.stops.findIndex((s) => s.id === over.id);
    if (oldIdx !== -1 && newIdx !== -1) {
      reorderStops(activeDay.id, oldIdx, newIdx);
    }
  }

  const biasStop = activeDay.stops[activeDay.stops.length - 1] ?? activeDay.stops[0];

  return (
    <aside className="flex h-full flex-col border-r border-border bg-surface text-fg">
      {/* Header */}
      <header className="space-y-3 border-b border-border px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-fg">
              <Compass className="h-4.5 w-4.5" />
            </span>
            <input
              id="trip-title"
              name="tripTitle"
              type="text"
              value={trip.title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Tên chuyến đi"
              className="min-w-0 flex-1 truncate rounded-md bg-transparent px-1 py-0.5 text-sm font-bold text-fg hover:bg-surface-muted focus:bg-bg focus:ring-2 focus:ring-accent/30 focus:outline-none"
            />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {trip.days.some((d) => d.stops.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Xóa toàn bộ địa điểm hiện tại và tạo chuyến đi mới?",
                    )
                  ) {
                    resetTrip();
                  }
                }}
                title="Tạo chuyến đi mới (xóa hết điểm)"
                aria-label="Tạo chuyến đi mới"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-bg text-fg-muted hover:border-red-300 hover:bg-red-50 hover:text-danger dark:hover:bg-red-950/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-bg text-fg hover:bg-surface-muted"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Quick actions row */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onOpenSamples}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-bg px-2 py-1.5 text-xs font-medium text-fg transition-colors hover:bg-surface-muted"
          >
            <Compass className="h-3.5 w-3.5 text-accent" />
            Mẫu
          </button>
          <button
            type="button"
            onClick={onOpenAi}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-accent/40 bg-accent/10 px-2 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Gợi ý AI
          </button>
          <button
            type="button"
            onClick={onOpenShare}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-bg px-2 py-1.5 text-xs font-medium text-fg transition-colors hover:bg-surface-muted"
          >
            <Share2 className="h-3.5 w-3.5 text-primary" />
            Xuất / QR
          </button>
        </div>

        {/* Transport selector */}
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-bg p-1">
          {(Object.keys(TRANSPORT_MODES) as TransportMode[]).map((mode) => {
            const Icon = TRANSPORT_ICONS[mode];
            const active = trip.transportMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setTransportMode(mode)}
                title={TRANSPORT_MODES[mode].note}
                className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-surface text-fg shadow-xs ring-1 ring-border"
                    : "text-fg-muted hover:text-fg"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{TRANSPORT_MODES[mode].shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Search input */}
        <SearchBar
          biasLat={biasStop?.lat}
          biasLon={biasStop?.lng}
          onSelectPlace={(p) =>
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
      </header>

      {/* Day tabs & start time */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5">
          {trip.days.map((day) => {
            const isActive = day.id === activeDay.id;
            return (
              <div key={day.id} className="group flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={() => setActiveDay(day.id)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    isActive
                      ? "bg-accent text-accent-fg"
                      : "bg-bg text-fg-muted hover:bg-surface-muted hover:text-fg"
                  }`}
                >
                  {day.label} ({day.stops.length})
                </button>
                {trip.days.length > 1 && isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        day.stops.length === 0 ||
                        window.confirm(`Xóa ${day.label} (${day.stops.length} điểm dừng)?`)
                      ) {
                        removeDay(day.id);
                      }
                    }}
                    aria-label={`Xóa ${day.label}`}
                    className="ml-0.5 cursor-pointer rounded p-0.5 text-fg-muted hover:text-danger"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={addDay}
            aria-label="Thêm ngày mới"
            className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-lg border border-dashed border-border px-2 py-1 text-xs font-medium text-fg-muted hover:border-accent hover:text-accent"
          >
            <Plus className="h-3 w-3" />
            Ngày
          </button>
        </div>

        <label className="flex shrink-0 items-center gap-1 text-[11px] text-fg-muted">
          <Clock className="h-3 w-3" />
          <input
            id="day-start-time"
            name="dayStartTime"
            type="time"
            value={activeDay.startTime}
            onChange={(e) => setDayStartTime(activeDay.id, e.target.value)}
            aria-label="Giờ xuất phát"
            className="rounded-md border border-border bg-bg px-1.5 py-0.5 text-[11px] font-medium text-fg focus:border-accent focus:outline-none"
          />
        </label>
      </div>

      {/* Notices & errors */}
      {(routingError || routingNotice) && (
        <div className="space-y-1.5 px-4 pt-2.5">
          {routingError && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200">
              {routingError}
            </div>
          )}
          {routingNotice && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
              {routingNotice}
            </div>
          )}
        </div>
      )}

      {/* Stops list (drag & drop + timeline connectors) */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {activeDay.stops.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-bg/50 p-6 text-center">
            <RouteIcon className="h-8 w-8 text-fg-muted" />
            <p className="mt-2 text-sm font-semibold text-fg">
              Chưa có địa điểm trong {activeDay.label}
            </p>
            <p className="mt-1 text-xs text-fg-muted">
              Tìm kiếm phía trên, bấm trực tiếp lên bản đồ để thêm điểm, hoặc thử nhanh lịch trình mẫu.
            </p>
            <button
              type="button"
              onClick={onLoadQuickSample}
              className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
            >
              <Compass className="h-3.5 w-3.5" />
              Mở mẫu Hà Nội 1 ngày
            </button>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={activeDay.stops.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-1.5">
                {activeDay.stops.map((stop, idx) => {
                  const entry = timeline.entries[idx]!;
                  return (
                    <div key={stop.id}>
                      {idx > 0 && (
                        <div className="my-1 ml-5 flex items-center gap-2 border-l-2 border-dashed border-border pl-3 text-[11px] text-fg-muted">
                          {entry.legFromPrev ? (
                            <>
                              <span className="font-medium text-accent">
                                {formatDurationVi(entry.legFromPrev.durationSeconds)}
                              </span>
                              <span>•</span>
                              <span>{formatDistanceVi(entry.legFromPrev.distanceMeters)}</span>
                            </>
                          ) : (
                            <span className="italic">Chưa tính chặng</span>
                          )}
                        </div>
                      )}
                      <StopCard
                        stop={stop}
                        index={idx}
                        arrivalMinutes={entry.arrivalMinutes}
                        departMinutes={entry.departMinutes}
                        lateWarning={entry.lateWarning}
                        isSelected={selectedStopId === stop.id}
                        allDays={trip.days}
                        activeDayId={activeDay.id}
                        onSelect={() => setSelectedStopId(stop.id)}
                        onUpdate={(patch) => updateStop(activeDay.id, stop.id, patch)}
                        onRemove={() => removeStop(activeDay.id, stop.id)}
                        onMoveToDay={(targetId) => moveStopToDay(activeDay.id, targetId, stop.id)}
                      />
                    </div>
                  );
                })}

                {timeline.returnLeg && timeline.returnArrivalMinutes !== null && (
                  <div className="mt-1 ml-5 flex items-center gap-2 border-l-2 border-dashed border-accent/60 pl-3 text-[11px] text-fg-muted">
                    <span>
                      Quay về điểm #1:{" "}
                      <strong className="text-accent">
                        {formatDurationVi(timeline.returnLeg.durationSeconds)}
                      </strong>{" "}
                      ({formatDistanceVi(timeline.returnLeg.distanceMeters)}) — tới lúc{" "}
                      <strong className="text-fg">
                        {formatMinutesToTime(timeline.returnArrivalMinutes)}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {/* Footer: TSP mode + optimize CTA + summary */}
      <footer className="space-y-2.5 border-t border-border bg-bg/70 px-4 py-3">
        {activeDay.stops.length >= 2 && (
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface p-0.5">
            {(Object.keys(TSP_MODES) as TspMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                title={TSP_MODES[mode].description}
                onClick={() => setTspMode(mode)}
                className={`cursor-pointer rounded-md px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                  trip.tspMode === mode
                    ? "bg-surface-muted text-fg"
                    : "text-fg-muted hover:text-fg"
                }`}
              >
                {TSP_MODES[mode].label}
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={routingLoading || activeDay.stops.length < 2}
            onClick={() => void optimizeDay(activeDay.id)}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-fg transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {routingLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RouteIcon className="h-4 w-4" />
            )}
            Tối ưu &amp; Vẽ đường
          </button>
          <button
            type="button"
            disabled={routingLoading || activeDay.stops.length < 2}
            onClick={() => void calculateDayRoute(activeDay.id)}
            title="Giữ nguyên thứ tự hiện tại và chỉ vẽ lại đường"
            className="cursor-pointer rounded-xl border border-border bg-surface px-3 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            Vẽ lại
          </button>
        </div>

        {tspSummary && (
          <p className="text-[11px] text-accent">
            Tối ưu bằng{" "}
            <strong>
              {tspSummary.algorithm === "held-karp"
                ? "Held-Karp DP"
                : tspSummary.algorithm === "or-opt+2-opt"
                  ? "Or-opt + Directed 2-Opt"
                  : "Trực tiếp"}
            </strong>
            {tspSummary.savedSeconds >= 60
              ? ` • tiết kiệm ~${formatDurationVi(tspSummary.savedSeconds)}`
              : " • đã ở thứ tự ngắn nhất"}
          </p>
        )}

        {activeDay.stops.length > 0 && (
          <div className="space-y-1 text-[11px] text-fg-muted">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {activeDay.label}:{" "}
                <strong className="text-fg">
                  {formatDistanceVi(timeline.totalDistanceMeters)}
                </strong>{" "}
                •{" "}
                <strong className="text-fg">
                  {formatDurationVi(timeline.totalTravelSeconds)}
                </strong>{" "}
                đi đường
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-fg">
                <Wallet className="h-3 w-3 text-fg-muted" />
                {formatVnd(timeline.totalCostVnd)}
                {trip.days.length > 1 && (
                  <span className="font-normal text-fg-muted">
                    / tổng {formatVnd(totalTripCost)}
                  </span>
                )}
              </span>
            </div>
            {timeline.endsAfter22h && (
              <p className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Lịch trình kết thúc sau 22:00 — cân nhắc bớt điểm hoặc dời sang ngày khác.
              </p>
            )}
          </div>
        )}
      </footer>
    </aside>
  );
}
