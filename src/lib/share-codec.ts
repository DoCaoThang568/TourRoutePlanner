import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from "lz-string";
import { z } from "zod";
import type { PlaceCategory, Trip } from "@/types/trip";

const categories = [
  "sightseeing",
  "food",
  "hotel",
  "checkin",
  "transit",
  "other",
] as const satisfies readonly PlaceCategory[];

const compactStopSchema = z.tuple([
  z.string().min(1).max(160), // name
  z.number().min(-90).max(90), // lat (5 decimals)
  z.number().min(-180).max(180), // lng (5 decimals)
  z.number().int().min(0).max(1440), // stayMinutes
  z.number().int().min(0).max(500_000_000), // costVnd
  z.enum(categories), // category
  z.string().max(400), // note
  z.string().max(240), // address
]);

const sharePayloadSchema = z.object({
  v: z.literal(1),
  t: z.string().min(1).max(120),
  m: z.enum(["motor_scooter", "auto", "bicycle", "pedestrian"]),
  o: z.enum(["open_start", "fixed_ends", "round_trip"]),
  d: z
    .array(
      z.object({
        l: z.string().min(1).max(60),
        s: z.string().regex(/^\d{2}:\d{2}$/),
        p: z.array(compactStopSchema).max(40),
      }),
    )
    .min(1)
    .max(14),
});

type SharePayloadV1 = z.infer<typeof sharePayloadSchema>;

function round5(n: number): number {
  return Math.round(n * 100_000) / 100_000;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Compresses minimal trip metadata into a URL-safe string for the `#trip=` fragment.
 * Never includes polyline geometry or turn-by-turn instructions.
 */
export function encodeTripToFragment(trip: Trip): string {
  const payload: SharePayloadV1 = {
    v: 1,
    t: trip.title.slice(0, 120),
    m: trip.transportMode,
    o: trip.tspMode,
    d: trip.days.slice(0, 14).map((day) => ({
      l: day.label.slice(0, 60),
      s: /^\d{2}:\d{2}$/.test(day.startTime) ? day.startTime : "08:00",
      p: day.stops.slice(0, 40).map((s) => [
        s.name.slice(0, 160),
        round5(s.lat),
        round5(s.lng),
        Math.max(0, Math.min(1440, Math.round(s.stayMinutes || 0))),
        Math.max(0, Math.round(s.costVnd || 0)),
        s.category,
        (s.note ?? "").slice(0, 400),
        (s.address ?? "").slice(0, 240),
      ]),
    })),
  };

  return compressToEncodedURIComponent(JSON.stringify(payload));
}

/**
 * Decodes and validates a `#trip=` fragment payload into a full Trip object.
 * Returns null if missing, corrupted, or unsupported schema version.
 */
export function decodeTripFromFragment(fragmentOrRaw: string): Trip | null {
  if (!fragmentOrRaw) return null;
  let encoded = fragmentOrRaw.trim();
  if (encoded.startsWith("#")) encoded = encoded.slice(1);
  if (encoded.startsWith("trip=")) encoded = encoded.slice(5);
  if (!encoded) return null;

  try {
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    const parsed = sharePayloadSchema.safeParse(JSON.parse(json));
    if (!parsed.success) return null;

    const data = parsed.data;
    return {
      id: makeId("trip"),
      version: 1,
      title: data.t,
      transportMode: data.m,
      tspMode: data.o,
      updatedAt: new Date().toISOString(),
      days: data.d.map((day, dIdx) => ({
        id: makeId(`day${dIdx + 1}`),
        label: day.l,
        startTime: day.s,
        stops: day.p.map(([name, lat, lng, stayMinutes, costVnd, category, note, address]) => ({
          id: makeId("stop"),
          name,
          address,
          lat,
          lng,
          stayMinutes,
          costVnd,
          category,
          note,
        })),
      })),
    };
  } catch {
    return null;
  }
}

export function buildShareUrl(origin: string, pathname: string, trip: Trip): string {
  const encoded = encodeTripToFragment(trip);
  return `${origin}${pathname}#trip=${encoded}`;
}
