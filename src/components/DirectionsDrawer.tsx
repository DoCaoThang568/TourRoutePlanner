"use client";

import { Navigation, X } from "lucide-react";
import { ROUTE_COLORS } from "@/lib/constants";
import { formatDistanceVi, formatDurationVi } from "@/lib/timeline";
import type { RouteResult, Stop } from "@/types/trip";

interface DirectionsDrawerProps {
  open: boolean;
  onClose: () => void;
  route: RouteResult | undefined;
  stops: Stop[];
}

export default function DirectionsDrawer({
  open,
  onClose,
  route,
  stops,
}: DirectionsDrawerProps) {
  if (!open || !route) return null;

  return (
    <aside className="no-print absolute right-4 bottom-4 left-4 z-30 flex max-h-[55vh] flex-col rounded-2xl border border-border bg-surface shadow-xl lg:top-16 lg:right-4 lg:bottom-auto lg:left-auto lg:max-h-[calc(100dvh-14.5rem)] lg:w-[360px]">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Navigation className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-fg">Chỉ đường chi tiết</h3>
          <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-fg-muted uppercase">
            {route.engine}
            {route.isFallback ? " • dự phòng" : ""}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng chỉ đường"
          className="cursor-pointer rounded-full p-1 text-fg-muted hover:bg-surface-muted hover:text-fg"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-border bg-bg/70 px-4 py-2 text-[11px] text-fg-muted">
        Tổng: <span className="font-semibold text-fg">{formatDistanceVi(route.totalDistanceMeters)}</span> •{" "}
        <span className="font-semibold text-fg">{formatDurationVi(route.totalDurationSeconds)}</span>{" "}
        (ước tính, chưa tính kẹt xe)
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {route.legs.map((leg, legIdx) => {
          const fromName = stops[leg.fromIndex]?.name ?? `Điểm #${leg.fromIndex + 1}`;
          const toName = stops[leg.toIndex]?.name ?? `Điểm #${leg.toIndex + 1}`;
          const color = ROUTE_COLORS[legIdx % ROUTE_COLORS.length]!;

          return (
            <section key={legIdx} className="space-y-2">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-fg">
                    Chặng {legIdx + 1}: {fromName} → {toName}
                  </p>
                  <p className="text-[11px] text-fg-muted">
                    {formatDistanceVi(leg.distanceMeters)} • {formatDurationVi(leg.durationSeconds)}
                  </p>
                </div>
              </div>

              <ol className="space-y-1.5 border-l-2 border-border pl-3 text-xs text-fg">
                {leg.instructions.map((step, sIdx) => (
                  <li key={sIdx} className="flex justify-between gap-2">
                    <span>{step.instruction}</span>
                    {step.distanceMeters > 0 && (
                      <span className="shrink-0 text-[11px] text-fg-muted">
                        {formatDistanceVi(step.distanceMeters)}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    </aside>
  );
}
