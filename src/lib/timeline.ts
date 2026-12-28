import type { DayPlan, RouteLeg } from "@/types/trip";
import { LATE_WARNING_MINUTES } from "@/lib/constants";

export interface StopTimelineEntry {
  stopId: string;
  index: number;
  arrivalMinutes: number;
  departMinutes: number;
  legFromPrev: RouteLeg | null;
  lateWarning: boolean;
}

export interface DayTimelineSummary {
  entries: StopTimelineEntry[];
  returnLeg: RouteLeg | null;
  returnArrivalMinutes: number | null;
  totalDistanceMeters: number;
  totalTravelSeconds: number;
  totalStayMinutes: number;
  totalCostVnd: number;
  endsAfter22h: boolean;
}

export function parseTimeToMinutes(time: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return 8 * 60;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const daysOffset = Math.floor(rounded / 1440);
  const minsInDay = rounded % 1440;
  const h = Math.floor(minsInDay / 60);
  const m = minsInDay % 60;
  const base = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return daysOffset > 0 ? `${base} (+${daysOffset})` : base;
}

export function formatDurationVi(seconds: number): string {
  const totalMin = Math.max(0, Math.round(seconds / 60));
  if (totalMin < 60) return `${totalMin} phút`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

export function formatDistanceVi(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0 m";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters >= 100000 ? 0 : 1)} km`;
}

export function formatVnd(amount: number): string {
  const safe = Math.max(0, Math.round(amount || 0));
  return `${safe.toLocaleString("vi-VN")} ₫`;
}

/**
 * Computes arrival/departure schedule and totals for a single day plan.
 * Note: Travel times come from Valhalla/OSRM estimates without live traffic.
 */
export function computeDayTimeline(
  day: DayPlan,
  legs: RouteLeg[] = [],
  isRoundTrip = false,
): DayTimelineSummary {
  let cursorMin = parseTimeToMinutes(day.startTime);
  let totalTravelSeconds = 0;
  let totalDistanceMeters = 0;
  let totalStayMinutes = 0;
  let totalCostVnd = 0;

  const entries: StopTimelineEntry[] = day.stops.map((stop, index) => {
    const legFromPrev = index > 0 ? (legs[index - 1] ?? null) : null;
    if (legFromPrev) {
      totalTravelSeconds += legFromPrev.durationSeconds;
      totalDistanceMeters += legFromPrev.distanceMeters;
      cursorMin += legFromPrev.durationSeconds / 60;
    }

    const arrivalMinutes = cursorMin;
    const stay = Math.max(0, stop.stayMinutes || 0);
    const departMinutes = arrivalMinutes + stay;
    totalStayMinutes += stay;
    totalCostVnd += Math.max(0, stop.costVnd || 0);
    cursorMin = departMinutes;

    return {
      stopId: stop.id,
      index,
      arrivalMinutes,
      departMinutes,
      legFromPrev,
      lateWarning: departMinutes > LATE_WARNING_MINUTES,
    };
  });

  let returnLeg: RouteLeg | null = null;
  let returnArrivalMinutes: number | null = null;

  if (isRoundTrip && day.stops.length >= 2 && legs.length >= day.stops.length) {
    returnLeg = legs[day.stops.length - 1] ?? null;
    if (returnLeg) {
      totalTravelSeconds += returnLeg.durationSeconds;
      totalDistanceMeters += returnLeg.distanceMeters;
      returnArrivalMinutes = cursorMin + returnLeg.durationSeconds / 60;
    }
  }

  const finalMinute = returnArrivalMinutes ?? cursorMin;
  return {
    entries,
    returnLeg,
    returnArrivalMinutes,
    totalDistanceMeters,
    totalTravelSeconds,
    totalStayMinutes,
    totalCostVnd,
    endsAfter22h: day.stops.length > 0 && finalMinute > LATE_WARNING_MINUTES,
  };
}
