import { describe, expect, it } from "vitest";
import { SAMPLE_TOURS } from "@/lib/sample-tours";
import {
  buildShareUrl,
  decodeTripFromFragment,
  encodeTripToFragment,
} from "@/lib/share-codec";

describe("share URL fragment codec", () => {
  it("round-trips full trip metadata including transportMode, tspMode, startTime, and Vietnamese notes", () => {
    const trip = SAMPLE_TOURS[1]!.trip;
    const encoded = encodeTripToFragment(trip);
    const decoded = decodeTripFromFragment(`#trip=${encoded}`);

    expect(decoded).not.toBeNull();
    if (!decoded) return;
    expect(decoded.version).toBe(1);
    expect(decoded.title).toBe(trip.title);
    expect(decoded.transportMode).toBe(trip.transportMode);
    expect(decoded.tspMode).toBe(trip.tspMode);
    expect(decoded.days).toHaveLength(2);
    expect(decoded.days[0]!.startTime).toBe("08:00");
    expect(decoded.days[1]!.stops[1]!.name).toBe("Bánh mì Phượng");
    expect(decoded.days[1]!.stops[1]!.note).toContain("Ăn trưa");
    expect(decoded.days[0]!.stops[0]!.lat).toBeCloseTo(16.06106, 5);
  });

  it("produces compact URLs well under 2000 chars for multi-day sample tours", () => {
    const url = buildShareUrl("https://tour.example.com", "/", SAMPLE_TOURS[1]!.trip);
    expect(url).toContain("#trip=");
    expect(url.length).toBeLessThan(1500);
  });

  it("returns null on malformed or invalid payloads", () => {
    expect(decodeTripFromFragment("")).toBeNull();
    expect(decodeTripFromFragment("#trip=not-valid-lz")).toBeNull();
    expect(decodeTripFromFragment("#other=abc")).toBeNull();
  });
});
