import { describe, expect, it } from "vitest";
import {
  computeDayTimeline,
  formatDistanceVi,
  formatDurationVi,
  formatMinutesToTime,
  formatVnd,
  parseTimeToMinutes,
} from "@/lib/timeline";
import type { DayPlan, RouteLeg } from "@/types/trip";

describe("timeline calculations", () => {
  it("parses and formats 24h time including next-day rollover", () => {
    expect(parseTimeToMinutes("08:30")).toBe(510);
    expect(parseTimeToMinutes("bad")).toBe(480);
    expect(formatMinutesToTime(510)).toBe("08:30");
    expect(formatMinutesToTime(24 * 60 + 15)).toBe("00:15 (+1)");
  });

  it("formats Vietnamese duration, distance, and currency", () => {
    expect(formatDurationVi(900)).toBe("15 phút");
    expect(formatDurationVi(3600)).toBe("1 giờ");
    expect(formatDurationVi(5100)).toBe("1 giờ 25 phút");
    expect(formatDistanceVi(650)).toBe("650 m");
    expect(formatDistanceVi(12450)).toBe("12.4 km");
    expect(formatVnd(150000)).toContain("150.000");
  });

  it("computes cumulative arrival/depart, round-trip return, and late warning", () => {
    const day: DayPlan = {
      id: "d1",
      label: "Ngày 1",
      startTime: "20:00",
      stops: [
        {
          id: "s1",
          name: "A",
          address: "",
          lat: 10,
          lng: 106,
          stayMinutes: 60,
          costVnd: 50000,
          category: "sightseeing",
          note: "",
        },
        {
          id: "s2",
          name: "B",
          address: "",
          lat: 10.1,
          lng: 106.1,
          stayMinutes: 60,
          costVnd: 100000,
          category: "food",
          note: "",
        },
      ],
    };

    const legs: RouteLeg[] = [
      {
        fromIndex: 0,
        toIndex: 1,
        distanceMeters: 5000,
        durationSeconds: 1800,
        coordinates: [],
        instructions: [],
      },
      {
        fromIndex: 1,
        toIndex: 0,
        distanceMeters: 5200,
        durationSeconds: 1800,
        coordinates: [],
        instructions: [],
      },
    ];

    const summary = computeDayTimeline(day, legs, true);
    expect(summary.entries[0]!.arrivalMinutes).toBe(20 * 60);
    expect(summary.entries[0]!.departMinutes).toBe(21 * 60);
    expect(summary.entries[1]!.arrivalMinutes).toBe(21 * 60 + 30);
    expect(summary.entries[1]!.departMinutes).toBe(22 * 60 + 30);
    expect(summary.entries[1]!.lateWarning).toBe(true);
    expect(summary.returnArrivalMinutes).toBe(23 * 60);
    expect(summary.totalDistanceMeters).toBe(10200);
    expect(summary.totalCostVnd).toBe(150000);
    expect(summary.endsAfter22h).toBe(true);
  });
});
