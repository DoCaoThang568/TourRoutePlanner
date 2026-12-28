"use client";

import { ArrowRight, Compass, X } from "lucide-react";
import { SAMPLE_TOURS, type SampleTour } from "@/lib/sample-tours";

interface SampleToursModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTour: (tour: SampleTour) => void;
}

export default function SampleToursModal({
  open,
  onClose,
  onSelectTour,
}: SampleToursModalProps) {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="samples-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-border bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="samples-modal-title"
              className="flex items-center gap-2 text-lg font-bold text-fg"
            >
              <Compass className="h-5 w-5 text-accent" />
              Lộ trình mẫu Việt Nam
            </h2>
            <p className="mt-0.5 text-xs text-fg-muted">
              Chọn 1 chuyến đi chuẩn tọa độ để trải nghiệm ngay (không tốn quota AI).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại mẫu"
            className="cursor-pointer rounded-full p-1.5 text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {SAMPLE_TOURS.map((tour) => (
            <button
              key={tour.id}
              type="button"
              onClick={() => {
                onSelectTour(tour);
                onClose();
              }}
              className="group flex w-full cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-bg p-4 text-left transition-all hover:border-accent hover:bg-surface"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-fg">{tour.title}</p>
                  <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                    {tour.durationBadge}
                  </span>
                </div>
                <p className="mt-1 text-xs text-fg-muted">{tour.subtitle}</p>
                <p className="mt-1.5 text-[11px] font-medium text-fg">
                  Ngân sách ước tính: {tour.estimatedBudget}
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-fg-muted transition-colors group-hover:bg-primary group-hover:text-primary-fg">
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
