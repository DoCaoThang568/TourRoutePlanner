import { describe, expect, it } from "vitest";
import {
  buildGoogleMapsLinks,
  exportTripToGpx,
  exportTripToJson,
  importTripFromJson,
} from "@/lib/exporters";
import { SAMPLE_TOURS } from "@/lib/sample-tours";
import type { Stop } from "@/types/trip";

function makeStops(count: number): Stop[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `s${i + 1}`,
    name: `Điểm ${i + 1}`,
    address: "",
    lat: 10.7 + i * 0.01,
    lng: 106.6 + i * 0.01,
    stayMinutes: 60,
    costVnd: 0,
    category: "sightseeing",
    note: "",
  }));
}

describe("exporters and Google Maps chunking", () => {
  it("sets official two-wheeler travelmode for motorbikes and splits mobile links at 5 stops with overlap", () => {
    const stops = makeStops(9);
    const mobileChunks = buildGoogleMapsLinks(stops, "motor_scooter", "mobile", false);
    expect(mobileChunks).toHaveLength(2);
    expect(mobileChunks[0]!.label).toBe("Điểm #1 → #5");
    expect(mobileChunks[1]!.label).toBe("Điểm #5 → #9");

    const url0 = new URL(mobileChunks[0]!.url);
    expect(url0.searchParams.get("travelmode")).toBe("two-wheeler");
    expect(url0.searchParams.get("waypoints")?.split("|")).toHaveLength(3);

    const desktopChunks = buildGoogleMapsLinks(stops, "motor_scooter", "desktop", false);
    expect(desktopChunks).toHaveLength(1);
    expect(new URL(desktopChunks[0]!.url).searchParams.get("waypoints")?.split("|")).toHaveLength(7);
  });

  it("handles 11-stop desktop chunking and round-trip trailing return", () => {
    const stops = makeStops(13);
    const desktopChunks = buildGoogleMapsLinks(stops, "auto", "desktop", true);
    expect(desktopChunks).toHaveLength(2);
    expect(new URL(desktopChunks[0]!.url).searchParams.get("travelmode")).toBe("driving");
    expect(desktopChunks[1]!.isReturnLeg).toBe(true);
    expect(desktopChunks[1]!.label).toBe("Điểm #11 → #1 (về xuất phát)");
  });

  it("exports valid escaped GPX 1.1 XML with waypoints and tracks", () => {
    const trip = SAMPLE_TOURS[0]!.trip;
    const gpx = exportTripToGpx(trip, {
      "hn-d1": {
        engine: "valhalla",
        isFallback: false,
        totalDistanceMeters: 1000,
        totalDurationSeconds: 180,
        legs: [
          {
            fromIndex: 0,
            toIndex: 1,
            distanceMeters: 1000,
            durationSeconds: 180,
            coordinates: [
              [105.85225, 21.02851],
              [105.84533, 21.03326],
            ],
            instructions: [],
          },
        ],
      },
    });
    expect(gpx).toContain('<gpx version="1.1"');
    expect(gpx).toContain("&amp;");
    expect(gpx).toContain("<wpt lat=");
    expect(gpx).toContain("<trkpt lat=");
  });

  it("imports both v2 JSON and legacy JavaFX JSON format", () => {
    const v2Json = exportTripToJson(SAMPLE_TOURS[0]!.trip);
    const v2Res = importTripFromJson(v2Json);
    expect(v2Res.ok).toBe(true);
    if (v2Res.ok) {
      expect(v2Res.sourceFormat).toBe("v2");
      expect(v2Res.trip.days[0]!.stops).toHaveLength(6);
    }

    const legacyJson = JSON.stringify({
      places: [
        {
          placeId: "N1",
          name: "Hồ Hoàn Kiếm",
          latitude: 21.0285,
          longitude: 105.8542,
          address: "Hà Nội",
        },
        {
          placeId: "W2",
          name: "Cầu Rồng",
          latitude: 16.061,
          longitude: 108.2275,
          address: "Đà Nẵng",
        },
      ],
      route: null,
    });
    const legacyRes = importTripFromJson(legacyJson);
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.sourceFormat).toBe("legacy-javafx");
      expect(legacyRes.trip.days[0]!.stops[0]!.name).toBe("Hồ Hoàn Kiếm");
      expect(legacyRes.trip.days[0]!.stops[1]!.lat).toBeCloseTo(16.061, 4);
    }

    expect(importTripFromJson("{bad json").ok).toBe(false);
    expect(importTripFromJson('{"foo":"bar"}').ok).toBe(false);
  });
});
