"use client";

import { PLACE_CATEGORIES, TRANSPORT_MODES } from "@/lib/constants";
import {
  computeDayTimeline,
  formatDistanceVi,
  formatDurationVi,
  formatMinutesToTime,
  formatVnd,
} from "@/lib/timeline";
import type { RouteResult, Trip } from "@/types/trip";

interface PrintSheetProps {
  trip: Trip;
  dayRoutes: Record<string, RouteResult | undefined>;
}

export default function PrintSheet({ trip, dayRoutes }: PrintSheetProps) {
  const totalCost = trip.days.reduce(
    (sum, d) => sum + d.stops.reduce((s2, st) => s2 + (st.costVnd || 0), 0),
    0,
  );

  return (
    <div className="hidden print:block print:p-8 print:text-slate-900">
      <div className="border-b-2 border-slate-900 pb-3">
        <h1 className="text-2xl font-bold">{trip.title}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Phương tiện: {TRANSPORT_MODES[trip.transportMode].label} • {trip.days.length} ngày • Ngân sách ước tính: {formatVnd(totalCost)}
        </p>
      </div>

      <div className="mt-6 space-y-6">
        {trip.days.map((day) => {
          const route = dayRoutes[day.id];
          const summary = computeDayTimeline(
            day,
            route?.legs ?? [],
            route?.isRoundTrip ?? trip.tspMode === "round_trip",
          );
          return (
            <section key={day.id} className="break-inside-avoid">
              <h2 className="text-lg font-bold">
                {day.label} — Xuất phát {day.startTime}
              </h2>
              <p className="text-xs text-slate-600">
                Quãng đường: {formatDistanceVi(summary.totalDistanceMeters)} • Đi đường: {formatDurationVi(summary.totalTravelSeconds)} • Chi phí ước tính: {formatVnd(summary.totalCostVnd)}
              </p>
              <table className="mt-2 w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-400 text-left">
                    <th className="py-1.5 pr-2">#</th>
                    <th className="py-1.5 pr-2">Giờ</th>
                    <th className="py-1.5 pr-2">Địa điểm</th>
                    <th className="py-1.5 pr-2">Loại</th>
                    <th className="py-1.5 pr-2">Chi phí</th>
                    <th className="py-1.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {day.stops.map((stop, idx) => {
                    const entry = summary.entries[idx]!;
                    return (
                      <tr key={stop.id} className="border-b border-slate-200 align-top">
                        <td className="py-1.5 pr-2 font-semibold">{idx + 1}</td>
                        <td className="py-1.5 pr-2 whitespace-nowrap">
                          {formatMinutesToTime(entry.arrivalMinutes)}–{formatMinutesToTime(entry.departMinutes)}
                        </td>
                        <td className="py-1.5 pr-2">
                          <div className="font-semibold">{stop.name}</div>
                          {stop.address && (
                            <div className="text-[10px] text-slate-600">{stop.address}</div>
                          )}
                        </td>
                        <td className="py-1.5 pr-2">{PLACE_CATEGORIES[stop.category].label}</td>
                        <td className="py-1.5 pr-2 whitespace-nowrap">{formatVnd(stop.costVnd)}</td>
                        <td className="py-1.5">{stop.note}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          );
        })}
      </div>
    </div>
  );
}
