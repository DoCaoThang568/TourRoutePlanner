import { afterEach, describe, expect, it, vi } from "vitest";
import { encodePolyline } from "@/lib/polyline";
import { getAiServerMode } from "@/lib/server/rate-limit";
import {
  formatOsrmStepVi,
  parseCoordsParam,
  parseValhallaRouteResponse,
} from "@/lib/server/routing";

describe("server routing helpers", () => {
  it("validates coords query parameter strictly", () => {
    expect(parseCoordsParam("10.7798,106.699;10.7725,106.698")).toEqual([
      { lat: 10.7798, lng: 106.699 },
      { lat: 10.7725, lng: 106.698 },
    ]);
    expect(parseCoordsParam("10.7798,106.699")).toBeNull(); // < 2 points
    expect(parseCoordsParam("99,106;10,106")).toBeNull(); // invalid lat
    expect(parseCoordsParam("abc,def;10,106")).toBeNull();
  });

  it("parses Valhalla precision-6 polyline shape into GeoJSON [lng, lat]", () => {
    const shape = encodePolyline(
      [
        [106.699, 10.7798],
        [106.696502, 10.772233],
      ],
      6,
    );
    const parsed = parseValhallaRouteResponse(
      {
        trip: {
          summary: { length: 1.355, time: 269.4 },
          legs: [
            {
              summary: { length: 1.355, time: 269.4 },
              shape,
              maneuvers: [
                {
                  instruction: "Rẽ trái vào Lê Thánh Tôn.",
                  length: 0.4,
                  time: 80,
                  street_names: ["Lê Thánh Tôn"],
                },
              ],
            },
          ],
        },
      },
      false,
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.engine).toBe("valhalla");
    expect(parsed!.isFallback).toBe(false);
    expect(parsed!.totalDistanceMeters).toBeCloseTo(1355, 1);
    expect(parsed!.legs[0]!.coordinates[0]![0]).toBeCloseTo(106.699, 5);
    expect(parsed!.legs[0]!.coordinates[0]![1]).toBeCloseTo(10.7798, 5);
    expect(parsed!.legs[0]!.instructions[0]!.instruction).toBe(
      "Rẽ trái vào Lê Thánh Tôn.",
    );
  });

  it("formats OSRM maneuver steps cleanly in Vietnamese", () => {
    expect(
      formatOsrmStepVi({
        name: "Nguyễn Huệ",
        maneuver: { type: "turn", modifier: "left" },
      }),
    ).toBe("Rẽ trái vào Nguyễn Huệ.");
    expect(
      formatOsrmStepVi({
        name: "Lê Duẩn",
        maneuver: { type: "roundabout", exit: 2 },
      }),
    ).toBe("Đi vào vòng xuyến, rẽ lối ra thứ 2 vào Lê Duẩn.");
  });
});

describe("AI server key production guard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("disables shared server GEMINI_API_KEY in production when Upstash Redis is missing", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GEMINI_API_KEY", "test-server-key");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

    expect(getAiServerMode()).toEqual({
      serverKeyEnabled: false,
      rateLimitMode: "byok-only",
    });
  });

  it("enables shared server GEMINI_API_KEY in production when Upstash Redis is configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GEMINI_API_KEY", "test-server-key");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "secret-token");

    expect(getAiServerMode()).toEqual({
      serverKeyEnabled: true,
      rateLimitMode: "upstash",
    });
  });
});
