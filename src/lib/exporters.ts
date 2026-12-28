import { z } from "zod";
import { TRANSPORT_MODES } from "@/lib/constants";
import type { RouteResult, Stop, TransportMode, Trip } from "@/types/trip";

export interface GoogleMapsChunk {
  chunkIndex: number;
  startStopNumber: number; // 1-based inclusive
  endStopNumber: number; // 1-based inclusive
  label: string;
  url: string;
  isReturnLeg?: boolean;
}

/**
 * Builds Google Maps Directions URLs with the official `travelmode` parameter
 * (including `two-wheeler` for motorbikes).
 *
 * Official Google Maps URLs limits:
 * - Mobile browser: max 3 waypoints (5 total stops including origin + destination).
 * - Desktop browser: max 9 waypoints (11 total stops including origin + destination).
 *
 * Longer days are split into overlapping chunks (e.g. 1->5, 5->9) so navigation continues seamlessly.
 */
export function buildGoogleMapsLinks(
  stops: Stop[],
  transportMode: TransportMode,
  device: "mobile" | "desktop",
  isRoundTrip = false,
): GoogleMapsChunk[] {
  if (stops.length < 2) return [];

  const maxStopsPerUrl = device === "mobile" ? 5 : 11;
  const travelmode = TRANSPORT_MODES[transportMode].googleMapsMode;

  // For round-trip, append the start stop at the end
  const effectiveStops = isRoundTrip ? [...stops, stops[0]!] : stops;
  const chunks: GoogleMapsChunk[] = [];

  let start = 0;
  let chunkIndex = 0;
  while (start < effectiveStops.length - 1) {
    const end = Math.min(start + maxStopsPerUrl - 1, effectiveStops.length - 1);
    const slice = effectiveStops.slice(start, end + 1);
    const origin = slice[0]!;
    const destination = slice[slice.length - 1]!;
    const waypoints = slice.slice(1, -1);

    const params = new URLSearchParams({
      api: "1",
      origin: `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`,
      destination: `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`,
      travelmode,
    });
    if (waypoints.length > 0) {
      params.set(
        "waypoints",
        waypoints.map((w) => `${w.lat.toFixed(6)},${w.lng.toFixed(6)}`).join("|"),
      );
    }

    const startNum = start + 1;
    const isReturnToStart = isRoundTrip && end === effectiveStops.length - 1;
    const endNum = isReturnToStart ? 1 : end + 1;

    chunks.push({
      chunkIndex,
      startStopNumber: startNum,
      endStopNumber: endNum,
      label: isReturnToStart
        ? `Điểm #${startNum} → #1 (về xuất phát)`
        : `Điểm #${startNum} → #${endNum}`,
      url: `https://www.google.com/maps/dir/?${params.toString()}`,
      isReturnLeg: isReturnToStart,
    });

    if (end === effectiveStops.length - 1) break;
    // Overlap destination of current chunk as origin of next chunk
    start = end;
    chunkIndex++;
  }

  return chunks;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Exports the entire trip (all days, stops, and optional computed track geometry) to GPX 1.1 XML.
 */
export function exportTripToGpx(
  trip: Trip,
  dayRoutes?: Record<string, RouteResult | undefined>,
): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="TourRoutePlanner v2.0" xmlns="http://www.topografix.com/GPX/1/1">',
    "  <metadata>",
    `    <name>${escapeXml(trip.title)}</name>`,
    `    <time>${escapeXml(trip.updatedAt)}</time>`,
    "  </metadata>",
  ];

  for (const day of trip.days) {
    day.stops.forEach((stop, idx) => {
      lines.push(`  <wpt lat="${stop.lat.toFixed(6)}" lon="${stop.lng.toFixed(6)}">`);
      lines.push(`    <name>${escapeXml(`${day.label} #${idx + 1} - ${stop.name}`)}</name>`);
      if (stop.address || stop.note) {
        const desc = [stop.address, stop.note].filter(Boolean).join(" — ");
        lines.push(`    <desc>${escapeXml(desc)}</desc>`);
      }
      lines.push("  </wpt>");
    });

    const route = dayRoutes?.[day.id];
    if (route && route.legs.length > 0) {
      lines.push("  <trk>");
      lines.push(`    <name>${escapeXml(`${trip.title} - ${day.label}`)}</name>`);
      for (const leg of route.legs) {
        if (leg.coordinates.length === 0) continue;
        lines.push("    <trkseg>");
        for (const [lng, lat] of leg.coordinates) {
          lines.push(`      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}" />`);
        }
        lines.push("    </trkseg>");
      }
      lines.push("  </trk>");
    }
  }

  lines.push("</gpx>");
  return lines.join("\n");
}

export function exportTripToJson(trip: Trip): string {
  return JSON.stringify(trip, null, 2);
}

const v2StopSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  address: z.string().default(""),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  stayMinutes: z.number().min(0).default(60),
  costVnd: z.number().min(0).default(0),
  category: z
    .enum(["sightseeing", "food", "hotel", "checkin", "transit", "other"])
    .default("sightseeing"),
  note: z.string().default(""),
  placeId: z.string().optional(),
  approxLocation: z.boolean().optional(),
});

const v2TripSchema = z.object({
  id: z.string().min(1),
  version: z.literal(1),
  title: z.string().min(1),
  transportMode: z
    .enum(["motor_scooter", "auto", "bicycle", "pedestrian"])
    .default("motor_scooter"),
  tspMode: z
    .enum(["open_start", "fixed_ends", "round_trip"])
    .default("open_start"),
  days: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        startTime: z.string().regex(/^\d{2}:\d{2}$/).default("08:00"),
        stops: z.array(v2StopSchema),
      }),
    )
    .min(1),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

/** Legacy JavaFX StorageService.LoadedRouteData JSON schema. */
const legacyJavaFxSchema = z.object({
  places: z
    .array(
      z.object({
        placeId: z.string().nullable().optional(),
        name: z.string().min(1),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        address: z.string().nullable().optional(),
      }),
    )
    .min(1),
});

export type ImportTripResult =
  | { ok: true; trip: Trip; sourceFormat: "v2" | "legacy-javafx" }
  | { ok: false; error: string };

/**
 * Parses either a v2 Web JSON trip OR a legacy JavaFX JSON route export.
 */
export function importTripFromJson(rawJson: string): ImportTripResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "File JSON không hợp lệ hoặc bị lỗi cú pháp." };
  }

  const v2 = v2TripSchema.safeParse(parsedJson);
  if (v2.success) {
    return { ok: true, trip: v2.data, sourceFormat: "v2" };
  }

  const legacy = legacyJavaFxSchema.safeParse(parsedJson);
  if (legacy.success) {
    const now = new Date().toISOString();
    const trip: Trip = {
      id: `imported_${Date.now()}`,
      version: 1,
      title: "Lộ trình nhập từ bản JavaFX",
      transportMode: "motor_scooter",
      tspMode: "open_start",
      updatedAt: now,
      days: [
        {
          id: "day_1",
          label: "Ngày 1",
          startTime: "08:00",
          stops: legacy.data.places.map((p, idx) => ({
            id: `legacy_stop_${idx}_${Date.now()}`,
            name: p.name,
            address: p.address ?? "",
            lat: p.latitude,
            lng: p.longitude,
            stayMinutes: 60,
            costVnd: 0,
            category: "sightseeing",
            note: "",
            placeId: p.placeId ?? undefined,
          })),
        },
      ],
    };
    return { ok: true, trip, sourceFormat: "legacy-javafx" };
  }

  return {
    ok: false,
    error: "Định dạng JSON không khớp với bản v2 hoặc bản JavaFX cũ.",
  };
}
