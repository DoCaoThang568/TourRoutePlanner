import { describe, expect, it } from "vitest";
import { decodePolyline, encodePolyline } from "@/lib/polyline";

describe("polyline codec", () => {
  it("round-trips precision 6 (Valhalla) in GeoJSON [lng, lat] order", () => {
    const coords: [number, number][] = [
      [106.699, 10.7798],
      [106.696502, 10.772233],
      [105.85225, 21.02851],
    ];
    const encoded = encodePolyline(coords, 6);
    const decoded = decodePolyline(encoded, 6);

    expect(decoded).toHaveLength(coords.length);
    for (let i = 0; i < coords.length; i++) {
      expect(decoded[i]![0]).toBeCloseTo(coords[i]![0], 6);
      expect(decoded[i]![1]).toBeCloseTo(coords[i]![1], 6);
    }
  });

  it("round-trips precision 5 (OSRM) accurately", () => {
    const coords: [number, number][] = [
      [108.22749, 16.06106],
      [108.32609, 15.87725],
    ];
    const decoded = decodePolyline(encodePolyline(coords, 5), 5);
    expect(decoded[0]![0]).toBeCloseTo(coords[0]![0], 5);
    expect(decoded[0]![1]).toBeCloseTo(coords[0]![1], 5);
    expect(decoded[1]![0]).toBeCloseTo(coords[1]![0], 5);
    expect(decoded[1]![1]).toBeCloseTo(coords[1]![1], 5);
  });

  it("handles precision mismatch demonstration and empty strings", () => {
    expect(decodePolyline("")).toEqual([]);
    const p6 = encodePolyline([[106.7, 10.78]], 6);
    // Decoding precision-6 string with precision-5 shifts coordinates by 10x
    const wrong = decodePolyline(p6, 5);
    expect(Math.abs(wrong[0]![0] - 106.7)).toBeGreaterThan(100);
  });
});
