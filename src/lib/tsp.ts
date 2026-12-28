import type { TspMode } from "@/types/trip";

export const EXACT_DP_LIMIT = 13;

export type TspResult =
  | {
      ok: true;
      /** Optimal permutation of input stop indices (always starts with 0). */
      order: number[];
      /** Total travel duration in seconds (includes return to 0 for round_trip). */
      totalDurationSeconds: number;
      algorithm: "held-karp" | "or-opt+2-opt" | "trivial";
      isRoundTrip: boolean;
    }
  | {
      ok: false;
      reason: string;
      unreachableNodes?: number[];
    };

function isReachable(val: number | null | undefined): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= 0;
}

/**
 * Computes exact asymmetric travel duration for a route ordering.
 * Returns null if any required edge is unreachable.
 */
export function computeRouteCost(
  order: readonly number[],
  durations: (number | null)[][],
  mode: TspMode,
): number | null {
  if (order.length <= 1) return 0;

  let total = 0;
  for (let i = 0; i < order.length - 1; i++) {
    const from = order[i]!;
    const to = order[i + 1]!;
    const edge = durations[from]?.[to];
    if (!isReachable(edge)) return null;
    total += edge;
  }

  if (mode === "round_trip") {
    const last = order[order.length - 1]!;
    const first = order[0]!;
    const returnEdge = durations[last]?.[first];
    if (!isReachable(returnEdge)) return null;
    total += returnEdge;
  }

  return total;
}

/**
 * Exact Held-Karp Bitmask DP solver for Asymmetric TSP (handles one-way streets).
 * Supports open_start, fixed_ends, and round_trip modes.
 * Complexity: O(N^2 * 2^N), fast (< 50 ms) for N <= 13.
 */
export function solveHeldKarp(
  durations: (number | null)[][],
  mode: TspMode,
): TspResult {
  const n = durations.length;
  const fixedEnd = mode === "fixed_ends" ? n - 1 : -1;

  // Map subset of nodes [1 .. n-1] (or [1 .. n-2] for fixed_ends)
  const midNodes: number[] = [];
  for (let i = 1; i < n; i++) {
    if (i !== fixedEnd) midNodes.push(i);
  }
  const m = midNodes.length;
  const fullMask = (1 << m) - 1;
  const totalStates = 1 << m;

  // dp[mask * m + j] = min cost starting at 0, visiting `mask`, ending at midNodes[j]
  const dp = new Float64Array(totalStates * m).fill(Number.POSITIVE_INFINITY);
  const parent = new Int16Array(totalStates * m).fill(-1);

  for (let j = 0; j < m; j++) {
    const node = midNodes[j]!;
    const edge = durations[0]?.[node];
    if (isReachable(edge)) {
      dp[(1 << j) * m + j] = edge;
    }
  }

  for (let mask = 1; mask < totalStates; mask++) {
    for (let j = 0; j < m; j++) {
      if ((mask & (1 << j)) === 0) continue;
      const curCost = dp[mask * m + j]!;
      if (!Number.isFinite(curCost)) continue;
      const fromNode = midNodes[j]!;

      for (let k = 0; k < m; k++) {
        if ((mask & (1 << k)) !== 0) continue;
        const toNode = midNodes[k]!;
        const edge = durations[fromNode]?.[toNode];
        if (!isReachable(edge)) continue;

        const nextMask = mask | (1 << k);
        const nextCost = curCost + edge;
        const idx = nextMask * m + k;
        if (nextCost < dp[idx]!) {
          dp[idx] = nextCost;
          parent[idx] = j;
        }
      }
    }
  }

  let bestCost = Number.POSITIVE_INFINITY;
  let bestLast = -1;

  for (let j = 0; j < m; j++) {
    const baseCost = dp[fullMask * m + j]!;
    if (!Number.isFinite(baseCost)) continue;
    const lastNode = midNodes[j]!;

    let finalCost = baseCost;
    if (mode === "fixed_ends") {
      const endEdge = durations[lastNode]?.[fixedEnd];
      if (!isReachable(endEdge)) continue;
      finalCost += endEdge;
    } else if (mode === "round_trip") {
      const retEdge = durations[lastNode]?.[0];
      if (!isReachable(retEdge)) continue;
      finalCost += retEdge;
    }

    if (finalCost < bestCost) {
      bestCost = finalCost;
      bestLast = j;
    }
  }

  if (bestLast === -1 || !Number.isFinite(bestCost)) {
    return {
      ok: false,
      reason:
        "Không tìm được lộ trình nối liền toàn bộ địa điểm (có thể tồn tại điểm nằm ở đảo/khu vực tách biệt không có đường bộ).",
    };
  }

  // Reconstruct path backwards
  const orderMid: number[] = [];
  let mask = fullMask;
  let cur = bestLast;
  while (cur !== -1) {
    orderMid.push(midNodes[cur]!);
    const prev = parent[mask * m + cur]!;
    mask ^= 1 << cur;
    cur = prev;
  }
  orderMid.reverse();

  const order = [0, ...orderMid];
  if (mode === "fixed_ends") {
    order.push(fixedEnd);
  }

  return {
    ok: true,
    order,
    totalDurationSeconds: bestCost,
    algorithm: "held-karp",
    isRoundTrip: mode === "round_trip",
  };
}

/**
 * Asymmetric heuristic solver: Nearest Neighbor + Or-opt (preserves internal
 * edge direction) + Directed 2-Opt (recomputes full reversed segment cost so
 * one-way streets are scored accurately).
 */
export function solveHeuristicTsp(
  durations: (number | null)[][],
  mode: TspMode,
): TspResult {
  const n = durations.length;
  const fixedEnd = mode === "fixed_ends" ? n - 1 : -1;

  // Build initial tour via greedy nearest neighbor
  const visited = new Uint8Array(n);
  const order: number[] = [0];
  visited[0] = 1;
  if (fixedEnd !== -1) visited[fixedEnd] = 1;

  while (order.length < (fixedEnd !== -1 ? n - 1 : n)) {
    const current = order[order.length - 1]!;
    let nextNode = -1;
    let bestEdge = Number.POSITIVE_INFINITY;

    for (let cand = 1; cand < n; cand++) {
      if (visited[cand]) continue;
      const edge = durations[current]?.[cand];
      if (isReachable(edge) && edge < bestEdge) {
        bestEdge = edge;
        nextNode = cand;
      }
    }

    if (nextNode === -1) {
      // Pick any unvisited node so improvement pass can try to repair connectivity
      for (let cand = 1; cand < n; cand++) {
        if (!visited[cand]) {
          nextNode = cand;
          break;
        }
      }
    }

    if (nextNode === -1) break;
    visited[nextNode] = 1;
    order.push(nextNode);
  }

  if (fixedEnd !== -1) {
    order.push(fixedEnd);
  }

  let bestCost = computeRouteCost(order, durations, mode);
  if (bestCost === null) {
    return {
      ok: false,
      reason:
        "Không tìm được lộ trình nối liền toàn bộ địa điểm (có cặp điểm không có đường bộ nối liền).",
    };
  }

  const mutableEnd = mode === "fixed_ends" ? order.length - 1 : order.length;

  let improved = true;
  let guard = 0;
  while (improved && guard < 100) {
    improved = false;
    guard++;

    // 1. Or-opt: relocate contiguous block of length 1, 2, or 3 (preserves internal direction)
    for (const segLen of [1, 2, 3]) {
      for (let i = 1; i + segLen <= mutableEnd; i++) {
        const segment = order.slice(i, i + segLen);
        const without = [...order.slice(0, i), ...order.slice(i + segLen)];
        const insertLimit =
          mode === "fixed_ends" ? without.length - 1 : without.length;

        for (let pos = 1; pos <= insertLimit; pos++) {
          if (pos === i) continue;
          const candidate = [
            ...without.slice(0, pos),
            ...segment,
            ...without.slice(pos),
          ];
          const candCost = computeRouteCost(candidate, durations, mode);
          if (candCost !== null && candCost + 1e-6 < bestCost) {
            order.splice(0, order.length, ...candidate);
            bestCost = candCost;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
      if (improved) break;
    }

    if (improved) continue;

    // 2. Directed 2-Opt: reverse [i..j] and recompute full asymmetric cost
    for (let i = 1; i < mutableEnd - 1; i++) {
      for (let j = i + 1; j < mutableEnd; j++) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, j + 1).reverse(),
          ...order.slice(j + 1),
        ];
        const candCost = computeRouteCost(candidate, durations, mode);
        if (candCost !== null && candCost + 1e-6 < bestCost) {
          order.splice(0, order.length, ...candidate);
          bestCost = candCost;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  return {
    ok: true,
    order,
    totalDurationSeconds: bestCost,
    algorithm: "or-opt+2-opt",
    isRoundTrip: mode === "round_trip",
  };
}

/**
 * Solves Asymmetric TSP on a travel-duration matrix.
 * - Uses exact Held-Karp Bitmask DP for N <= 13.
 * - Uses Nearest Neighbor + Or-opt + Directed 2-Opt for N > 13.
 */
export function solveTsp(
  durations: (number | null)[][],
  mode: TspMode,
): TspResult {
  const n = durations.length;
  if (n === 0) {
    return {
      ok: true,
      order: [],
      totalDurationSeconds: 0,
      algorithm: "trivial",
      isRoundTrip: mode === "round_trip",
    };
  }

  for (let i = 0; i < n; i++) {
    if (!durations[i] || durations[i]!.length !== n) {
      return {
        ok: false,
        reason: "Ma trận thời gian không hợp lệ (không phải ma trận vuông).",
      };
    }
  }

  if (n === 1) {
    return {
      ok: true,
      order: [0],
      totalDurationSeconds: 0,
      algorithm: "trivial",
      isRoundTrip: false,
    };
  }

  if (n === 2) {
    const cost = computeRouteCost([0, 1], durations, mode);
    if (cost === null) {
      return {
        ok: false,
        reason:
          "Không tìm được đường bộ nối liền giữa hai địa điểm đã chọn.",
      };
    }
    return {
      ok: true,
      order: [0, 1],
      totalDurationSeconds: cost,
      algorithm: "trivial",
      isRoundTrip: mode === "round_trip",
    };
  }

  // Quick connectivity check: every non-start node must be reachable from at least one other node
  const unreachableNodes: number[] = [];
  for (let i = 0; i < n; i++) {
    let hasOut = false;
    let hasIn = false;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (isReachable(durations[i]?.[j])) hasOut = true;
      if (isReachable(durations[j]?.[i])) hasIn = true;
    }
    const needIn = i !== 0 || mode === "round_trip";
    const needOut =
      mode === "round_trip" || (mode === "fixed_ends" ? i !== n - 1 : i === 0);
    if ((needIn && !hasIn) || (needOut && !hasOut)) {
      unreachableNodes.push(i);
    }
  }

  if (unreachableNodes.length > 0) {
    return {
      ok: false,
      reason: `Có ${unreachableNodes.length} địa điểm không kết nối được bằng đường bộ với phần còn lại.`,
      unreachableNodes,
    };
  }

  if (n <= EXACT_DP_LIMIT) {
    return solveHeldKarp(durations, mode);
  }
  return solveHeuristicTsp(durations, mode);
}
