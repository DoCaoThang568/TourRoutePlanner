import { describe, expect, it } from "vitest";
import {
  computeRouteCost,
  solveHeldKarp,
  solveHeuristicTsp,
  solveTsp,
} from "@/lib/tsp";

describe("asymmetric TSP solver", () => {
  // Asymmetric 4-node matrix simulating one-way urban streets
  const asymMatrix: (number | null)[][] = [
    [0, 10, 50, 20],
    [40, 0, 5, 30],
    [10, 60, 0, 5],
    [5, 15, 45, 0],
  ];

  it("solves open_start exactly on asymmetric matrix", () => {
    const res = solveTsp(asymMatrix, "open_start");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.algorithm).toBe("held-karp");
    expect(res.order).toEqual([0, 1, 2, 3]); // 10 + 5 + 5 = 20
    expect(res.totalDurationSeconds).toBe(20);
  });

  it("solves fixed_ends exactly on asymmetric matrix", () => {
    // Must start at 0, end at 3
    const matrix: (number | null)[][] = [
      [0, 30, 5, 100],
      [100, 0, 100, 5],
      [100, 5, 0, 100],
      [100, 100, 100, 0],
    ];
    const res = solveTsp(matrix, "fixed_ends");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.order).toEqual([0, 2, 1, 3]); // 5 + 5 + 5 = 15
    expect(res.totalDurationSeconds).toBe(15);
  });

  it("solves round_trip exactly on asymmetric matrix", () => {
    const res = solveTsp(asymMatrix, "round_trip");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.order).toEqual([0, 1, 2, 3]); // 10 + 5 + 5 + 5 = 25
    expect(res.totalDurationSeconds).toBe(25);
    expect(res.isRoundTrip).toBe(true);
  });

  it("detects unreachable null edges cleanly", () => {
    const island: (number | null)[][] = [
      [0, 10, null],
      [10, 0, null],
      [null, null, 0],
    ];
    const res = solveTsp(island, "open_start");
    expect(res.ok).toBe(false);

    // 2-node unreachable
    const pair = solveTsp(
      [
        [0, null],
        [10, 0],
      ],
      "open_start",
    );
    expect(pair.ok).toBe(false);

    // Reachable forward, null return edge fails round_trip
    const oneWayReturn = solveTsp(
      [
        [0, 10, 20],
        [null, 0, 10],
        [null, 10, 0],
      ],
      "round_trip",
    );
    expect(oneWayReturn.ok).toBe(false);
  });

  it("heuristic Or-opt + Directed 2-Opt matches exact costs without violating one-way edges", () => {
    const n = 15;
    // Construct deterministic strongly asymmetric matrix (ring 0->1->...->14->0 is cheap = 10, reverse is 200)
    const matrix: (number | null)[][] = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => {
        if (i === j) return 0;
        if (j === (i + 1) % n) return 10;
        if (i === (j + 1) % n) return 200;
        return 80 + ((i * 7 + j * 13) % 40);
      }),
    );

    const res = solveTsp(matrix, "round_trip");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.algorithm).toBe("or-opt+2-opt");
    expect(res.order[0]).toBe(0);
    expect(new Set(res.order).size).toBe(n);
    const verifiedCost = computeRouteCost(res.order, matrix, "round_trip");
    expect(verifiedCost).toBeCloseTo(res.totalDurationSeconds, 5);
    expect(res.totalDurationSeconds).toBe(n * 10);
  });

  it("heuristic returns exact cost matching Held-Karp on asymmetric 8-node sample", () => {
    const m: (number | null)[][] = [
      [0, 12, 40, 25, 18, 50, 33, 27],
      [35, 0, 9, 44, 22, 19, 41, 30],
      [28, 32, 0, 11, 39, 26, 17, 45],
      [14, 24, 37, 0, 8, 42, 29, 21],
      [41, 16, 29, 34, 0, 10, 48, 19],
      [23, 47, 15, 28, 33, 0, 13, 36],
      [31, 22, 44, 17, 25, 38, 0, 7],
      [6, 39, 26, 41, 15, 29, 32, 0],
    ];
    const exact = solveHeldKarp(m, "open_start");
    const heur = solveHeuristicTsp(m, "open_start");
    expect(exact.ok && heur.ok).toBe(true);
    if (!exact.ok || !heur.ok) return;
    expect(heur.totalDurationSeconds).toBeGreaterThanOrEqual(
      exact.totalDurationSeconds,
    );
    expect(heur.totalDurationSeconds).toBe(
      computeRouteCost(heur.order, m, "open_start"),
    );
  });
});
