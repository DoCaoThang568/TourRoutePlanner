"use client";

import { useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Link2,
  Printer,
  QrCode,
  Upload,
  X,
} from "lucide-react";
import {
  buildGoogleMapsLinks,
  exportTripToGpx,
  exportTripToJson,
  importTripFromJson,
} from "@/lib/exporters";
import { buildShareUrl } from "@/lib/share-codec";
import type { DayPlan, RouteResult, Trip } from "@/types/trip";

type TabId = "qr" | "share" | "desktop" | "files";

interface ShareExportModalProps {
  open: boolean;
  onClose: () => void;
  trip: Trip;
  activeDay: DayPlan;
  dayRoutes: Record<string, RouteResult | undefined>;
  onImportTrip: (trip: Trip, sourceFormat: "v2" | "legacy-javafx") => void;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ShareExportModal({
  open,
  onClose,
  trip,
  activeDay,
  dayRoutes,
  onImportTrip,
}: ShareExportModalProps) {
  const [tab, setTab] = useState<TabId>("qr");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importOk, setImportOk] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isRoundTrip = trip.tspMode === "round_trip";

  const mobileChunks = useMemo(
    () => buildGoogleMapsLinks(activeDay.stops, trip.transportMode, "mobile", isRoundTrip),
    [activeDay.stops, trip.transportMode, isRoundTrip],
  );

  const desktopChunks = useMemo(
    () => buildGoogleMapsLinks(activeDay.stops, trip.transportMode, "desktop", isRoundTrip),
    [activeDay.stops, trip.transportMode, isRoundTrip],
  );

  const shareUrl = useMemo(() => {
    if (!open || typeof window === "undefined") return "";
    return buildShareUrl(window.location.origin, window.location.pathname, trip);
  }, [open, trip]);

  if (!open) return null;

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleFileChange(ev: React.ChangeEvent<HTMLInputElement>) {
    setImportError(null);
    setImportOk(null);
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = importTripFromJson(text);
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }
      setImportOk(
        parsed.sourceFormat === "legacy-javafx"
          ? "Đã nhập thành công file JSON từ bản đồ án JavaFX cũ!"
          : "Đã nhập thành công file lịch trình v2!",
      );
      onImportTrip(parsed.trip, parsed.sourceFormat);
    } catch {
      setImportError("Không đọc được file JSON.");
    } finally {
      ev.target.value = "";
    }
  }

  const tabs: { id: TabId; label: string; icon: typeof QrCode }[] = [
    { id: "qr", label: "QR Điện thoại", icon: QrCode },
    { id: "share", label: "Link chia sẻ", icon: Link2 },
    { id: "desktop", label: "Google Maps", icon: ExternalLink },
    { id: "files", label: "Xuất / Nhập", icon: FileJson },
  ];

  const safeSlug = trip.title
    .toLowerCase()
    .replaceAll("đ", "d")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "tour-route";

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="share-modal-title" className="text-lg font-bold text-fg">
              Chia sẻ &amp; Xuất lộ trình
            </h2>
            <p className="mt-0.5 text-xs text-fg-muted">
              Đang xem: <strong className="text-fg">{activeDay.label}</strong> ({activeDay.stops.length} điểm dừng)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại chia sẻ"
            className="cursor-pointer rounded-full p-1.5 text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-bg p-1">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                tab === id
                  ? "bg-surface text-fg shadow-xs ring-1 ring-border"
                  : "text-fg-muted hover:text-fg"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        <div className="mt-4">
          {tab === "qr" && (
            <div className="space-y-3">
              <p className="text-xs text-fg-muted">
                Trình duyệt di động chỉ nhận tối đa <strong>3 điểm trung gian</strong> (tổng 5 điểm/link). Ứng dụng đã tự chia chặng gối đầu (VD: 1→5, 5→9) để dẫn đường liên mạch.
                {trip.transportMode === "motor_scooter" && (
                  <> Đã gắn sẵn <code>travelmode=two-wheeler</code>.</>
                )}
              </p>

              {mobileChunks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-fg-muted">
                  Thêm ít nhất 2 địa điểm trong {activeDay.label} để tạo mã QR Google Maps.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {mobileChunks.map((chunk) => (
                    <div
                      key={chunk.chunkIndex}
                      className="flex flex-col items-center rounded-xl border border-border bg-bg p-3 text-center"
                    >
                      <p className="text-xs font-bold text-fg">{chunk.label}</p>
                      <div className="mt-2 rounded-xl bg-white p-2.5 shadow-xs">
                        <QRCodeSVG value={chunk.url} size={140} />
                      </div>
                      <div className="mt-2.5 flex w-full gap-1.5">
                        <a
                          href={chunk.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-accent px-2 py-1.5 text-[11px] font-semibold text-accent-fg hover:bg-accent-hover"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Mở
                        </a>
                        <button
                          type="button"
                          onClick={() => void copyText(`m-${chunk.chunkIndex}`, chunk.url)}
                          aria-label={`Sao chép liên kết Google Maps ${chunk.label}`}
                          className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-border bg-surface px-2 py-1.5 text-[11px] font-medium text-fg hover:bg-surface-muted"
                        >
                          {copiedKey === `m-${chunk.chunkIndex}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "share" && (
            <div className="space-y-3">
              <p className="text-xs text-fg-muted">
                Toàn bộ lịch trình được nén tối giản vào <strong>URL fragment (<code>#trip=</code>)</strong> — không gửi dữ liệu cá nhân lên máy chủ và không kèm polyline để giữ link gọn nhẹ.
              </p>
              <textarea
                readOnly
                rows={4}
                value={shareUrl}
                className="w-full rounded-xl border border-border bg-bg p-3 font-mono text-[11px] text-fg focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    shareUrl.length < 1800
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                  }`}
                >
                  Độ dài: {shareUrl.length} ký tự
                  {shareUrl.length >= 1800 ? " (hơi dài với một số app chat)" : " (gọn đẹp)"}
                </span>
                <button
                  type="button"
                  onClick={() => void copyText("share", shareUrl)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
                >
                  {copiedKey === "share" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép link
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {tab === "desktop" && (
            <div className="space-y-3">
              <p className="text-xs text-fg-muted">
                Trên máy tính, Google Maps hỗ trợ tối đa <strong>9 điểm trung gian</strong> (11 điểm/link).
              </p>
              {desktopChunks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-fg-muted">
                  Thêm ít nhất 2 địa điểm để tạo link Google Maps.
                </p>
              ) : (
                desktopChunks.map((chunk) => (
                  <div
                    key={chunk.chunkIndex}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-bg p-3"
                  >
                    <span className="text-xs font-semibold text-fg">{chunk.label}</span>
                    <div className="flex gap-1.5">
                      <a
                        href={chunk.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Mở Google Maps
                      </a>
                      <button
                        type="button"
                        onClick={() => void copyText(`d-${chunk.chunkIndex}`, chunk.url)}
                        aria-label={`Sao chép liên kết Google Maps ${chunk.label}`}
                        className="cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-muted"
                      >
                        {copiedKey === `d-${chunk.chunkIndex}` ? "Đã chép" : "Copy"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "files" && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      `${safeSlug}.gpx`,
                      exportTripToGpx(trip, dayRoutes),
                      "application/gpx+xml;charset=utf-8",
                    )
                  }
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 py-2.5 text-xs font-semibold text-fg hover:border-accent hover:bg-surface-muted"
                >
                  <Download className="h-4 w-4 text-accent" />
                  Tải .GPX
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      `${safeSlug}.json`,
                      exportTripToJson(trip),
                      "application/json;charset=utf-8",
                    )
                  }
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 py-2.5 text-xs font-semibold text-fg hover:border-accent hover:bg-surface-muted"
                >
                  <FileJson className="h-4 w-4 text-primary" />
                  Tải .JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setTimeout(() => window.print(), 150);
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 py-2.5 text-xs font-semibold text-fg hover:border-accent hover:bg-surface-muted"
                >
                  <Printer className="h-4 w-4 text-fg-muted" />
                  In / Lưu PDF
                </button>
              </div>

              <div className="rounded-xl border border-dashed border-border bg-bg p-4 text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Nhập file .JSON (hỗ trợ cả bản JavaFX cũ)
                </button>
                {importError && (
                  <p className="mt-2 text-xs text-danger">{importError}</p>
                )}
                {importOk && (
                  <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {importOk}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
