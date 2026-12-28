"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { solveTsp } from "@/lib/tsp";
import type {
  DayPlan,
  MatrixResult,
  RouteResult,
  RoutingEngine,
  Stop,
  TransportMode,
  Trip,
  TspMode,
} from "@/types/trip";

export interface TspSummary {
  algorithm: "held-karp" | "or-opt+2-opt" | "trivial";
  savedSeconds: number;
  totalDurationSeconds: number;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function createInitialTrip(): Trip {
  return {
    id: makeId("trip"),
    version: 1,
    title: "Chuyến đi Việt Nam mới",
    transportMode: "motor_scooter",
    tspMode: "open_start",
    updatedAt: new Date().toISOString(),
    days: [
      {
        id: "day_1",
        label: "Ngày 1",
        startTime: "08:00",
        stops: [],
      },
    ],
  };
}

function computeOrderCost(
  count: number,
  durations: (number | null)[][],
  mode: TspMode,
): number | null {
  if (count <= 1) return 0;
  let total = 0;
  for (let i = 0; i < count - 1; i++) {
    const v = durations[i]?.[i + 1];
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    total += v;
  }
  if (mode === "round_trip") {
    const ret = durations[count - 1]?.[0];
    if (typeof ret !== "number" || !Number.isFinite(ret)) return null;
    total += ret;
  }
  return total;
}

interface TripStoreState {
  trip: Trip;
  activeDayId: string;
  darkMode: boolean;
  // Runtime (not persisted)
  dayRoutes: Record<string, RouteResult | undefined>;
  selectedStopId: string | null;
  flyIndex: number | null;
  routingLoading: boolean;
  routingError: string | null;
  routingNotice: string | null;
  lastTspSummary: Record<string, TspSummary | undefined>;
  directionsOpen: boolean;

  // Actions
  setTitle: (title: string) => void;
  setTransportMode: (mode: TransportMode) => void;
  setTspMode: (mode: TspMode) => void;
  toggleDarkMode: () => void;
  setDarkMode: (dark: boolean) => void;
  setActiveDay: (dayId: string) => void;
  addDay: () => void;
  removeDay: (dayId: string) => void;
  resetTrip: () => void;
  setDayStartTime: (dayId: string, startTime: string) => void;

  addStop: (stop: Omit<Stop, "id"> & { id?: string }, dayId?: string) => boolean;
  updateStop: (dayId: string, stopId: string, patch: Partial<Stop>) => void;
  removeStop: (dayId: string, stopId: string) => void;
  reorderStops: (dayId: string, fromIndex: number, toIndex: number) => void;
  moveStopToDay: (fromDayId: string, toDayId: string, stopId: string) => void;

  loadTrip: (trip: Trip) => void;
  setSelectedStopId: (stopId: string | null) => void;
  setFlyIndex: (index: number | null) => void;
  setDirectionsOpen: (open: boolean) => void;
  clearMessages: () => void;

  calculateDayRoute: (dayId?: string, pinnedEngine?: RoutingEngine) => Promise<void>;
  optimizeDay: (dayId?: string) => Promise<void>;
}

const initialTrip = createInitialTrip();

export const useTripStore = create<TripStoreState>()(
  persist(
    (set, get) => ({
      trip: initialTrip,
      activeDayId: initialTrip.days[0]!.id,
      darkMode: false,
      dayRoutes: {},
      selectedStopId: null,
      flyIndex: null,
      routingLoading: false,
      routingError: null,
      routingNotice: null,
      lastTspSummary: {},
      directionsOpen: false,

      setTitle: (title) =>
        set((s) => ({
          trip: { ...s.trip, title, updatedAt: new Date().toISOString() },
        })),

      setTransportMode: (transportMode) => {
        const state = get();
        const activeDay = state.trip.days.find((d) => d.id === state.activeDayId);
        const hadRoute = Boolean(activeDay && state.dayRoutes[activeDay.id]);
        set((s) => ({
          trip: { ...s.trip, transportMode, updatedAt: new Date().toISOString() },
          dayRoutes: {},
          lastTspSummary: {},
          routingError: null,
          routingNotice: null,
        }));
        if (hadRoute && activeDay && activeDay.stops.length >= 2) {
          void get().calculateDayRoute(activeDay.id);
        }
      },

      setTspMode: (tspMode) => {
        const state = get();
        const activeDay = state.trip.days.find((d) => d.id === state.activeDayId);
        const hadRoute = Boolean(activeDay && state.dayRoutes[activeDay.id]);
        set((s) => ({
          trip: { ...s.trip, tspMode, updatedAt: new Date().toISOString() },
          dayRoutes: {},
          lastTspSummary: {},
          routingError: null,
        }));
        if (hadRoute && activeDay && activeDay.stops.length >= 2) {
          void get().calculateDayRoute(activeDay.id);
        }
      },

      toggleDarkMode: () => set((s) => ({ darkMode: !s.darkMode })),
      setDarkMode: (darkMode) => set({ darkMode }),

      setActiveDay: (activeDayId) =>
        set({
          activeDayId,
          selectedStopId: null,
          flyIndex: null,
          routingError: null,
          routingNotice: null,
        }),

      addDay: () =>
        set((s) => {
          const nextNum = s.trip.days.length + 1;
          const newDay: DayPlan = {
            id: makeId(`day${nextNum}`),
            label: `Ngày ${nextNum}`,
            startTime: "08:00",
            stops: [],
          };
          return {
            trip: {
              ...s.trip,
              days: [...s.trip.days, newDay],
              updatedAt: new Date().toISOString(),
            },
            activeDayId: newDay.id,
          };
        }),

      removeDay: (dayId) =>
        set((s) => {
          if (s.trip.days.length <= 1) return s;
          const remaining = s.trip.days
            .filter((d) => d.id !== dayId)
            .map((d, idx) => ({ ...d, label: `Ngày ${idx + 1}` }));
          const nextActive =
            s.activeDayId === dayId ? remaining[0]!.id : s.activeDayId;
          const nextRoutes = { ...s.dayRoutes };
          delete nextRoutes[dayId];
          return {
            trip: { ...s.trip, days: remaining, updatedAt: new Date().toISOString() },
            activeDayId: nextActive,
            dayRoutes: nextRoutes,
            selectedStopId: null,
            flyIndex: null,
          };
        }),

      resetTrip: () => {
        const fresh = createInitialTrip();
        set({
          trip: fresh,
          activeDayId: fresh.days[0]!.id,
          dayRoutes: {},
          lastTspSummary: {},
          selectedStopId: null,
          flyIndex: null,
          routingError: null,
          routingNotice: null,
          directionsOpen: false,
        });
      },

      setDayStartTime: (dayId, startTime) =>
        set((s) => ({
          trip: {
            ...s.trip,
            days: s.trip.days.map((d) =>
              d.id === dayId ? { ...d, startTime } : d,
            ),
            updatedAt: new Date().toISOString(),
          },
        })),

      addStop: (rawStop, targetDayId) => {
        const state = get();
        const dayId = targetDayId ?? state.activeDayId;
        const day = state.trip.days.find((d) => d.id === dayId);
        if (!day) return false;

        const duplicate = day.stops.some(
          (existing) =>
            (rawStop.placeId && existing.placeId === rawStop.placeId) ||
            (Math.abs(existing.lat - rawStop.lat) < 0.0001 &&
              Math.abs(existing.lng - rawStop.lng) < 0.0001 &&
              existing.name.toLowerCase() === rawStop.name.toLowerCase()),
        );
        if (duplicate) {
          set({ routingNotice: `"${rawStop.name}" đã có trong ${day.label}.` });
          return false;
        }

        const newStop: Stop = {
          ...rawStop,
          id: rawStop.id ?? makeId("stop"),
        };

        set((s) => {
          const nextRoutes = { ...s.dayRoutes };
          delete nextRoutes[dayId];
          return {
            trip: {
              ...s.trip,
              days: s.trip.days.map((d) =>
                d.id === dayId ? { ...d, stops: [...d.stops, newStop] } : d,
              ),
              updatedAt: new Date().toISOString(),
            },
            dayRoutes: nextRoutes,
            selectedStopId: newStop.id,
            routingNotice: null,
            routingError: null,
          };
        });
        return true;
      },

      updateStop: (dayId, stopId, patch) =>
        set((s) => ({
          trip: {
            ...s.trip,
            days: s.trip.days.map((d) =>
              d.id === dayId
                ? {
                    ...d,
                    stops: d.stops.map((st) =>
                      st.id === stopId ? { ...st, ...patch } : st,
                    ),
                  }
                : d,
            ),
            updatedAt: new Date().toISOString(),
          },
        })),

      removeStop: (dayId, stopId) =>
        set((s) => {
          const nextRoutes = { ...s.dayRoutes };
          delete nextRoutes[dayId];
          const nextTsp = { ...s.lastTspSummary };
          delete nextTsp[dayId];
          return {
            trip: {
              ...s.trip,
              days: s.trip.days.map((d) =>
                d.id === dayId
                  ? { ...d, stops: d.stops.filter((st) => st.id !== stopId) }
                  : d,
              ),
              updatedAt: new Date().toISOString(),
            },
            dayRoutes: nextRoutes,
            lastTspSummary: nextTsp,
            selectedStopId: s.selectedStopId === stopId ? null : s.selectedStopId,
          };
        }),

      reorderStops: (dayId, fromIndex, toIndex) =>
        set((s) => {
          if (fromIndex === toIndex) return s;
          const nextRoutes = { ...s.dayRoutes };
          delete nextRoutes[dayId];
          const nextTsp = { ...s.lastTspSummary };
          delete nextTsp[dayId];
          return {
            trip: {
              ...s.trip,
              days: s.trip.days.map((d) => {
                if (d.id !== dayId) return d;
                const copy = [...d.stops];
                const [moved] = copy.splice(fromIndex, 1);
                if (!moved) return d;
                copy.splice(toIndex, 0, moved);
                return { ...d, stops: copy };
              }),
              updatedAt: new Date().toISOString(),
            },
            dayRoutes: nextRoutes,
            lastTspSummary: nextTsp,
          };
        }),

      moveStopToDay: (fromDayId, toDayId, stopId) =>
        set((s) => {
          if (fromDayId === toDayId) return s;
          const src = s.trip.days.find((d) => d.id === fromDayId);
          const stop = src?.stops.find((st) => st.id === stopId);
          if (!stop) return s;
          const nextRoutes = { ...s.dayRoutes };
          delete nextRoutes[fromDayId];
          delete nextRoutes[toDayId];
          return {
            trip: {
              ...s.trip,
              days: s.trip.days.map((d) => {
                if (d.id === fromDayId) {
                  return { ...d, stops: d.stops.filter((st) => st.id !== stopId) };
                }
                if (d.id === toDayId) {
                  return { ...d, stops: [...d.stops, stop] };
                }
                return d;
              }),
              updatedAt: new Date().toISOString(),
            },
            dayRoutes: nextRoutes,
            activeDayId: toDayId,
            selectedStopId: stop.id,
          };
        }),

      loadTrip: (trip) =>
        set({
          trip,
          activeDayId: trip.days[0]?.id ?? "day_1",
          dayRoutes: {},
          lastTspSummary: {},
          selectedStopId: null,
          flyIndex: null,
          routingError: null,
          routingNotice: null,
          directionsOpen: false,
        }),

      setSelectedStopId: (selectedStopId) => set({ selectedStopId }),
      setFlyIndex: (flyIndex) => set({ flyIndex }),
      setDirectionsOpen: (directionsOpen) => set({ directionsOpen }),
      clearMessages: () => set({ routingError: null, routingNotice: null }),

      calculateDayRoute: async (targetDayId, pinnedEngine) => {
        const state = get();
        const dayId = targetDayId ?? state.activeDayId;
        const day = state.trip.days.find((d) => d.id === dayId);
        if (!day || day.stops.length < 2) {
          set((s) => {
            const nextRoutes = { ...s.dayRoutes };
            delete nextRoutes[dayId];
            return { dayRoutes: nextRoutes };
          });
          return;
        }

        const coordsStr = day.stops
          .map((st) => `${st.lat.toFixed(6)},${st.lng.toFixed(6)}`)
          .join(";");
        const roundTrip = state.trip.tspMode === "round_trip";
        const params = new URLSearchParams({
          mode: state.trip.transportMode,
          coords: coordsStr,
          roundTrip: roundTrip ? "1" : "0",
        });
        if (pinnedEngine) {
          params.set("engine", pinnedEngine);
        }

        set({ routingLoading: true, routingError: null, routingNotice: null });

        try {
          const res = await fetch(`/api/route?${params.toString()}`);
          const data = (await res.json()) as RouteResult & { error?: string };
          if (!res.ok) {
            set({
              routingLoading: false,
              routingError: data.error || "Không thể tính đường đi.",
            });
            return;
          }

          set((s) => ({
            routingLoading: false,
            routingNotice: data.warning ?? null,
            dayRoutes: { ...s.dayRoutes, [dayId]: data },
          }));
        } catch {
          set({
            routingLoading: false,
            routingError: "Không thể kết nối máy chủ chỉ đường.",
          });
        }
      },

      optimizeDay: async (targetDayId) => {
        const state = get();
        const dayId = targetDayId ?? state.activeDayId;
        const day = state.trip.days.find((d) => d.id === dayId);
        if (!day || day.stops.length < 2) {
          set({ routingError: "Cần ít nhất 2 địa điểm để tối ưu lộ trình." });
          return;
        }

        // For 2 stops, just draw route directly without a separate matrix call
        if (day.stops.length === 2) {
          await get().calculateDayRoute(dayId);
          return;
        }

        set({
          routingLoading: true,
          routingError: null,
          routingNotice: "Đang tính ma trận thời gian giữa các điểm...",
        });

        try {
          const coordsStr = day.stops
            .map((st) => `${st.lat.toFixed(6)},${st.lng.toFixed(6)}`)
            .join(";");
          const mRes = await fetch(
            `/api/matrix?mode=${encodeURIComponent(state.trip.transportMode)}&coords=${encodeURIComponent(coordsStr)}`,
          );
          const matrix = (await mRes.json()) as MatrixResult & { error?: string };
          if (!mRes.ok) {
            set({
              routingLoading: false,
              routingNotice: null,
              routingError: matrix.error || "Không thể lấy ma trận thời gian.",
            });
            return;
          }

          const beforeCost = computeOrderCost(
            day.stops.length,
            matrix.durations,
            state.trip.tspMode,
          );
          const tspRes = solveTsp(matrix.durations, state.trip.tspMode);
          if (!tspRes.ok) {
            set({
              routingLoading: false,
              routingNotice: null,
              routingError: tspRes.reason,
            });
            return;
          }

          const reorderedStops = tspRes.order.map((idx) => day.stops[idx]!);
          const savedSeconds =
            beforeCost !== null
              ? Math.max(0, Math.round(beforeCost - tspRes.totalDurationSeconds))
              : 0;

          set((s) => ({
            trip: {
              ...s.trip,
              days: s.trip.days.map((d) =>
                d.id === dayId ? { ...d, stops: reorderedStops } : d,
              ),
              updatedAt: new Date().toISOString(),
            },
            lastTspSummary: {
              ...s.lastTspSummary,
              [dayId]: {
                algorithm: tspRes.algorithm,
                savedSeconds,
                totalDurationSeconds: tspRes.totalDurationSeconds,
              },
            },
            routingNotice: matrix.warning ?? null,
          }));

          // Pin the exact same engine returned by /api/matrix when fetching /api/route
          await get().calculateDayRoute(dayId, matrix.engine);
        } catch {
          set({
            routingLoading: false,
            routingNotice: null,
            routingError: "Không thể tối ưu lộ trình lúc này. Vui lòng thử lại.",
          });
        }
      },
    }),
    {
      name: "tour-route-planner-v2",
      partialize: (state) => ({
        trip: state.trip,
        activeDayId: state.activeDayId,
        darkMode: state.darkMode,
      }),
    },
  ),
);
