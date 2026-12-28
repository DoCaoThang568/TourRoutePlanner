"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, KeyRound, Loader2, Sparkles, X } from "lucide-react";
import { MAX_AI_GEOCODE_DISTANCE_KM } from "@/lib/constants";
import { haversineKm } from "@/lib/geo";
import type { PlaceCategory, PlaceSearchResult, Stop, Trip } from "@/types/trip";

const STYLE_PRESETS = [
  "Ẩm thực địa phương",
  "Cafe & Check-in",
  "Văn hóa & Lịch sử",
  "Khám phá thiên nhiên",
  "Phượt xe máy",
  "Nghỉ dưỡng nhẹ nhàng",
];

interface AiPlanRaw {
  title: string;
  cityCenter: { lat: number; lng: number };
  days: {
    label: string;
    startTime: string;
    stops: {
      name: string;
      addressHint: string;
      approxLat: number;
      approxLng: number;
      stayMinutes: number;
      estimatedCostVnd: number;
      category: PlaceCategory;
      note: string;
    }[];
  }[];
}

interface AiPlannerModalProps {
  open: boolean;
  onClose: () => void;
  onPlanReady: (trip: Trip) => void;
}

const BYOK_STORAGE_KEY = "trp_gemini_api_key";

export default function AiPlannerModal({
  open,
  onClose,
  onPlanReady,
}: AiPlannerModalProps) {
  const [destination, setDestination] = useState("Đà Lạt");
  const [days, setDays] = useState(2);
  const [selectedStyles, setSelectedStyles] = useState<string[]>([
    "Ẩm thực địa phương",
    "Cafe & Check-in",
  ]);
  const [budget, setBudget] = useState<"tiết kiệm" | "vừa phải" | "thoải mái">(
    "vừa phải",
  );
  const [startLocation, setStartLocation] = useState("");
  const [apiKey, setApiKey] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem(BYOK_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [serverMode, setServerMode] = useState<{
    serverKeyEnabled: boolean;
    rateLimitMode: "upstash" | "dev" | "byok-only";
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/ai-plan")
      .then((r) => r.json())
      .then((d) => setServerMode(d))
      .catch(() => setServerMode({ serverKeyEnabled: false, rateLimitMode: "byok-only" }));
  }, [open]);

  if (!open) return null;

  function toggleStyle(style: string) {
    setSelectedStyles((prev) =>
      prev.includes(style) ? prev.filter((s) => s !== style) : [...prev, style],
    );
  }

  async function verifyStopsSequentially(plan: AiPlanRaw): Promise<Trip> {
    const totalStops = plan.days.reduce((sum, d) => sum + d.stops.length, 0);
    let done = 0;

    const builtDays = [];
    for (let dIdx = 0; dIdx < plan.days.length; dIdx++) {
      const rawDay = plan.days[dIdx]!;
      const verifiedStops: Stop[] = [];

      for (let sIdx = 0; sIdx < rawDay.stops.length; sIdx++) {
        const rs = rawDay.stops[sIdx]!;
        done += 1;
        setProgress({
          done,
          total: totalStops,
          label: `Đang xác minh tọa độ (${done}/${totalStops}): ${rs.name}`,
        });

        let lat = rs.approxLat;
        let lng = rs.approxLng;
        let address = rs.addressHint || destination;
        let approxLocation = true;
        let placeId: string | undefined;

        try {
          const query = `${rs.name}, ${destination}`;
          const params = new URLSearchParams({
            q: query,
            lat: String(plan.cityCenter.lat),
            lon: String(plan.cityCenter.lng),
          });
          const res = await fetch(`/api/geocode?${params.toString()}`);
          if (res.ok) {
            const data = (await res.json()) as { results?: PlaceSearchResult[] };
            const top = data.results?.[0];
            if (top) {
              const distKm = haversineKm(plan.cityCenter, {
                lat: top.lat,
                lng: top.lng,
              });
              if (distKm <= MAX_AI_GEOCODE_DISTANCE_KM) {
                lat = top.lat;
                lng = top.lng;
                if (top.address) address = top.address;
                placeId = top.placeId;
                approxLocation = false;
              }
            }
          }
        } catch {
          // Keep Gemini approximate coordinates and mark approxLocation=true
        }

        verifiedStops.push({
          id: `ai_${dIdx + 1}_${sIdx + 1}_${Date.now()}`,
          name: rs.name,
          address,
          lat,
          lng,
          stayMinutes: rs.stayMinutes,
          costVnd: rs.estimatedCostVnd,
          category: rs.category,
          note: rs.note,
          placeId,
          approxLocation,
        });

        // Gentle throttle to respect Photon public server policy
        if (done < totalStops) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }

      builtDays.push({
        id: `ai_day_${dIdx + 1}_${Date.now()}`,
        label: rawDay.label || `Ngày ${dIdx + 1}`,
        startTime: rawDay.startTime || "08:00",
        stops: verifiedStops,
      });
    }

    return {
      id: `ai_trip_${Date.now()}`,
      version: 1,
      title: plan.title || `Khám phá ${destination} (${days} ngày)`,
      transportMode: "motor_scooter",
      tspMode: "open_start",
      days: builtDays,
      updatedAt: new Date().toISOString(),
    };
  }

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setError(null);

    const trimmedKey = apiKey.trim();
    if (!trimmedKey && serverMode && !serverMode.serverKeyEnabled) {
      setError(
        "Chế độ công khai hiện yêu cầu nhập Gemini API Key cá nhân (BYOK). Lấy key miễn phí tại aistudio.google.com rồi dán vào ô bên dưới.",
      );
      return;
    }

    if (trimmedKey) {
      try {
        window.localStorage.setItem(BYOK_STORAGE_KEY, trimmedKey);
      } catch {
        // ignore
      }
    }

    setLoading(true);
    setProgress({ done: 0, total: 1, label: "Đang nhờ Gemini lên ý tưởng lịch trình..." });

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (trimmedKey) {
        headers["X-Gemini-Api-Key"] = trimmedKey;
      }

      const res = await fetch("/api/ai-plan", {
        method: "POST",
        headers,
        body: JSON.stringify({
          destination: destination.trim(),
          days,
          style: selectedStyles.join(", ") || "Khám phá tổng hợp",
          budget,
          startLocation: startLocation.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        plan?: AiPlanRaw;
        error?: string;
      };
      if (!res.ok || !data.plan) {
        setError(data.error || "Không tạo được lịch trình lúc này.");
        return;
      }

      const trip = await verifyStopsSequentially(data.plan);
      onPlanReady(trip);
      onClose();
    } catch {
      setError("Lỗi mạng khi gọi AI. Vui lòng thử lại.");
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }

  const requiresByok = serverMode !== null && !serverMode.serverKeyEnabled;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-modal-title"
      onClick={() => !loading && onClose()}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="ai-modal-title"
              className="flex items-center gap-2 text-lg font-bold text-fg"
            >
              <Sparkles className="h-5 w-5 text-accent" />
              Gợi ý lịch trình bằng AI
            </h2>
            <p className="mt-0.5 text-xs text-fg-muted">
              Gemini đề xuất địa điểm → hệ thống tự xác minh tọa độ trên OpenStreetMap và tối ưu đường đi.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Đóng AI Planner"
            className="cursor-pointer rounded-full p-1.5 text-fg-muted hover:bg-surface-muted hover:text-fg disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5 text-sm">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-semibold text-fg">Điểm đến</label>
              <input
                type="text"
                required
                minLength={2}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="VD: Đà Lạt, Huế, Phú Quốc..."
                className="mt-1 h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-fg">Số ngày</label>
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="mt-1 h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} ngày
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-fg">Gu du lịch</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {STYLE_PRESETS.map((style) => {
                const active = selectedStyles.includes(style);
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => toggleStyle(style)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-accent bg-accent text-accent-fg"
                        : "border-border bg-bg text-fg-muted hover:text-fg"
                    }`}
                  >
                    {style}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-fg">Ngân sách</label>
              <select
                value={budget}
                onChange={(e) =>
                  setBudget(e.target.value as "tiết kiệm" | "vừa phải" | "thoải mái")
                }
                className="mt-1 h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
              >
                <option value="tiết kiệm">Tiết kiệm</option>
                <option value="vừa phải">Vừa phải</option>
                <option value="thoải mái">Thoải mái</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-fg">Điểm xuất phát (tùy chọn)</label>
              <input
                type="text"
                value={startLocation}
                onChange={(e) => setStartLocation(e.target.value)}
                placeholder="VD: Chợ Đà Lạt"
                className="mt-1 h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-bg p-3">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-fg">
              <KeyRound className="h-3.5 w-3.5 text-accent" />
              Gemini API Key cá nhân (BYOK){" "}
              {!requiresByok && (
                <span className="font-normal text-fg-muted">(tùy chọn)</span>
              )}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIza..."
              className="mt-1.5 h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <p className="mt-1 text-[11px] leading-snug text-fg-muted">
              {requiresByok
                ? "Trên production chưa gắn Upstash Redis nên key máy chủ được tắt để tránh lạm dụng quota. Key bạn nhập chỉ lưu cục bộ trong trình duyệt."
                : "Máy chủ đã bật rate-limit (5 lượt/giờ). Bạn có thể dán key riêng nếu muốn dùng không giới hạn."}
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <p>
              Mọi địa điểm và chi phí do AI đề xuất chỉ mang tính <strong>ước tính</strong>. Những điểm không khớp OSM trong bán kính 35 km sẽ được gắn cờ để bạn kiểm tra lại.
            </p>
          </div>

          {error && (
            <p className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200">
              {error}
            </p>
          )}

          {progress && (
            <div className="space-y-1.5 rounded-xl border border-accent/30 bg-accent/10 p-3">
              <div className="flex items-center gap-2 text-xs font-medium text-accent">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {progress.label}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full bg-accent transition-all"
                  style={{
                    width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-fg transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tạo lịch trình...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Tạo &amp; Xác minh lịch trình
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
