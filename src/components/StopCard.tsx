"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  GripVertical,
  Trash2,
  Wallet,
} from "lucide-react";
import { PLACE_CATEGORIES, ROUTE_COLORS, STAY_PRESETS } from "@/lib/constants";
import { formatMinutesToTime, formatVnd } from "@/lib/timeline";
import type { DayPlan, PlaceCategory, Stop } from "@/types/trip";

interface StopCardProps {
  stop: Stop;
  index: number;
  arrivalMinutes: number;
  departMinutes: number;
  lateWarning: boolean;
  isSelected: boolean;
  allDays: DayPlan[];
  activeDayId: string;
  onSelect: () => void;
  onUpdate: (patch: Partial<Stop>) => void;
  onRemove: () => void;
  onMoveToDay: (targetDayId: string) => void;
}

export default function StopCard({
  stop,
  index,
  arrivalMinutes,
  departMinutes,
  lateWarning,
  isSelected,
  allDays,
  activeDayId,
  onSelect,
  onUpdate,
  onRemove,
  onMoveToDay,
}: StopCardProps) {
  const [expanded, setExpanded] = useState(false);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: stop.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const markerColor = ROUTE_COLORS[index % ROUTE_COLORS.length]!;
  const catMeta = PLACE_CATEGORIES[stop.category];

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border transition-all ${
        isDragging ? "z-50 opacity-85 shadow-xl" : "shadow-xs"
      } ${
        isSelected
          ? "border-accent bg-surface ring-1 ring-accent/40"
          : "border-border bg-surface hover:border-fg-muted/40"
      }`}
    >
      <div className="flex items-start gap-2 p-2.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Kéo để đổi thứ tự điểm ${stop.name}`}
          className="mt-1 cursor-grab touch-none rounded p-0.5 text-fg-muted hover:bg-surface-muted hover:text-fg active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onSelect}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-xs font-bold text-white"
          style={{ backgroundColor: markerColor }}
          aria-label={`Xem điểm ${index + 1} trên bản đồ`}
        >
          {index + 1}
        </button>

        <div className="min-w-0 flex-1" onClick={onSelect}>
          <div className="flex items-start justify-between gap-2">
            <p className="cursor-pointer text-sm font-semibold leading-snug text-fg">
              {stop.name}
            </p>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((v) => !v);
                }}
                aria-label={expanded ? "Thu gọn chi tiết" : "Mở chi tiết"}
                className="cursor-pointer rounded p-1 text-fg-muted hover:bg-surface-muted hover:text-fg"
              >
                {expanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                aria-label={`Xóa ${stop.name}`}
                className="cursor-pointer rounded p-1 text-fg-muted hover:bg-red-50 hover:text-danger dark:hover:bg-red-950/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-fg-muted">
            <span
              className={`inline-flex items-center gap-1 font-medium ${
                lateWarning ? "text-amber-700 dark:text-amber-300" : ""
              }`}
            >
              <Clock className="h-3 w-3" />
              {formatMinutesToTime(arrivalMinutes)} – {formatMinutesToTime(departMinutes)}
              <span className="opacity-75">({stop.stayMinutes}p)</span>
            </span>
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${catMeta.badgeClass}`}
            >
              {catMeta.label}
            </span>
            {stop.costVnd > 0 && (
              <span className="inline-flex items-center gap-0.5 font-medium text-fg">
                <Wallet className="h-3 w-3 text-fg-muted" />
                {formatVnd(stop.costVnd)}
              </span>
            )}
          </div>

          {stop.approxLocation && (
            <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Vị trí ước tính — cần kiểm tra
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ approxLocation: false });
                }}
                className="inline-flex cursor-pointer items-center gap-0.5 font-semibold underline"
              >
                <CheckCircle2 className="h-3 w-3" />
                Đã xác nhận
              </button>
            </div>
          )}

          {stop.note && !expanded && (
            <p className="mt-1 line-clamp-1 text-xs text-fg-muted italic">
              {stop.note}
            </p>
          )}
        </div>
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-border bg-bg/60 p-3 text-xs">
          {stop.address && (
            <p className="text-fg-muted">
              <span className="font-medium text-fg">Địa chỉ:</span> {stop.address}
            </p>
          )}

          <div>
            <label className="font-medium text-fg">Thời gian tham quan (phút)</label>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {STAY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onUpdate({ stayMinutes: preset })}
                  className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                    stop.stayMinutes === preset
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-border bg-surface text-fg hover:bg-surface-muted"
                  }`}
                >
                  {preset >= 60 ? `${preset / 60}h` : `${preset}p`}
                </button>
              ))}
              <input
                type="number"
                min={0}
                max={720}
                value={stop.stayMinutes}
                onChange={(e) =>
                  onUpdate({ stayMinutes: Math.max(0, Number(e.target.value) || 0) })
                }
                aria-label="Số phút tham quan"
                className="w-20 rounded-lg border border-border bg-surface px-2 py-1 text-xs text-fg focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`cat-${stop.id}`} className="font-medium text-fg">
                Phân loại
              </label>
              <select
                id={`cat-${stop.id}`}
                name={`category-${stop.id}`}
                value={stop.category}
                onChange={(e) => onUpdate({ category: e.target.value as PlaceCategory })}
                className="mt-1 w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {Object.entries(PLACE_CATEGORIES).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`cost-${stop.id}`} className="font-medium text-fg">
                Chi phí ước tính (₫)
              </label>
              <input
                id={`cost-${stop.id}`}
                name={`cost-${stop.id}`}
                type="number"
                min={0}
                step={5000}
                value={stop.costVnd}
                onChange={(e) =>
                  onUpdate({ costVnd: Math.max(0, Number(e.target.value) || 0) })
                }
                className="mt-1 w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`note-${stop.id}`} className="font-medium text-fg">
              Ghi chú
            </label>
            <textarea
              id={`note-${stop.id}`}
              name={`note-${stop.id}`}
              rows={2}
              value={stop.note}
              onChange={(e) => onUpdate({ note: e.target.value })}
              placeholder="Món nên gọi, giờ mở cửa, mẹo gửi xe..."
              className="mt-1 w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
            />
          </div>

          {allDays.length > 1 && (
            <div>
              <label htmlFor={`move-${stop.id}`} className="font-medium text-fg">
                Chuyển sang ngày khác
              </label>
              <select
                id={`move-${stop.id}`}
                name={`move-${stop.id}`}
                value={activeDayId}
                onChange={(e) => onMoveToDay(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {allDays.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
