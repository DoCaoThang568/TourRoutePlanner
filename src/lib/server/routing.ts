import { decodePolyline } from "@/lib/polyline";
import { fetchJsonWithTimeout } from "@/lib/server/http";
import type {
  DirectionStep,
  LatLng,
  MatrixResult,
  RouteLeg,
  RouteResult,
  RoutingEngine,
  TransportMode,
} from "@/types/trip";

const VALHALLA_URL = (
  process.env.VALHALLA_URL?.trim() || "https://valhalla1.openstreetmap.de"
).replace(/\/+$/, "");

const FOSSGIS_OSRM_URLS: Record<"car" | "bike" | "foot", string> = {
  car: (
    process.env.FOSSGIS_OSRM_CAR_URL?.trim() ||
    "https://routing.openstreetmap.de/routed-car"
  ).replace(/\/+$/, ""),
  bike: (
    process.env.FOSSGIS_OSRM_BIKE_URL?.trim() ||
    "https://routing.openstreetmap.de/routed-bike"
  ).replace(/\/+$/, ""),
  foot: (
    process.env.FOSSGIS_OSRM_FOOT_URL?.trim() ||
    "https://routing.openstreetmap.de/routed-foot"
  ).replace(/\/+$/, ""),
};

const OSRM_DEMO_CAR_URL = "https://router.project-osrm.org";

/**
 * Default snap radius is 5m (matching openstreetmap.org) so waypoints never
 * accidentally snap across a canal or onto a rear alley.
 * Wider radii are ONLY attempted after a snap/no-path error (171 / 442).
 */
const VALHALLA_RADIUS_LADDER = [5, 50, 150] as const;

export function parseCoordsParam(raw: string | null, maxPoints = 25): LatLng[] | null {
  if (!raw) return null;
  const parts = raw.split(";").map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > maxPoints) return null;

  const coords: LatLng[] = [];
  for (const part of parts) {
    const [latStr, lngStr] = part.split(",");
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }
    coords.push({ lat, lng });
  }
  return coords;
}

function isValhallaSnapError(bodyText: string): boolean {
  return (
    bodyText.includes('"error_code":171') ||
    bodyText.includes('"error_code": 171') ||
    bodyText.includes('"error_code":442') ||
    bodyText.includes('"error_code": 442') ||
    /No suitable edges|No path could be found/i.test(bodyText)
  );
}

interface ValhallaManeuver {
  instruction?: string;
  length?: number; // km when units = kilometers
  time?: number; // seconds
  street_names?: string[];
}

interface ValhallaLeg {
  summary: { length: number; time: number };
  shape: string;
  maneuvers?: ValhallaManeuver[];
}

interface ValhallaRouteResponse {
  trip?: {
    legs?: ValhallaLeg[];
    summary?: { length: number; time: number };
  };
}

export function parseValhallaRouteResponse(
  data: ValhallaRouteResponse,
  roundTrip: boolean,
  warning?: string,
): RouteResult | null {
  const tripLegs = data.trip?.legs;
  if (!tripLegs || tripLegs.length === 0) return null;

  const legs: RouteLeg[] = tripLegs.map((leg, i) => ({
    fromIndex: i,
    toIndex: roundTrip && i === tripLegs.length - 1 ? 0 : i + 1,
    distanceMeters: (leg.summary?.length ?? 0) * 1000,
    durationSeconds: leg.summary?.time ?? 0,
    // Valhalla always returns precision-6 encoded polylines
    coordinates: decodePolyline(leg.shape, 6),
    instructions: (leg.maneuvers ?? []).map((m) => ({
      instruction: m.instruction ?? "",
      distanceMeters: (m.length ?? 0) * 1000,
      durationSeconds: m.time ?? 0,
      streetName: m.street_names?.[0],
    })),
  }));

  const totalDistanceMeters =
    data.trip?.summary?.length !== undefined
      ? data.trip.summary.length * 1000
      : legs.reduce((acc, l) => acc + l.distanceMeters, 0);
  const totalDurationSeconds =
    data.trip?.summary?.time !== undefined
      ? data.trip.summary.time
      : legs.reduce((acc, l) => acc + l.durationSeconds, 0);

  return {
    engine: "valhalla",
    isFallback: false,
    warning,
    totalDistanceMeters,
    totalDurationSeconds,
    legs,
    isRoundTrip: roundTrip,
  };
}

interface ValhallaMatrixResponse {
  sources_to_targets?: {
    time: number | null;
    distance: number | null;
  }[][];
}

function hasIsolatedNode(durations: (number | null)[][]): boolean {
  const n = durations.length;
  for (let i = 0; i < n; i++) {
    let anyOut = false;
    let anyIn = false;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (durations[i]?.[j] !== null && durations[i]?.[j] !== undefined) anyOut = true;
      if (durations[j]?.[i] !== null && durations[j]?.[i] !== undefined) anyIn = true;
    }
    if (!anyOut || !anyIn) return true;
  }
  return false;
}

type RoutingOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; kind: "no_path" | "unavailable"; message?: string };

// FOSSGIS Valhalla enforces sources.length * targets.length <= 100 (error_code 150).
const VALHALLA_MAX_MATRIX_PAIRS = 100;

export async function fetchValhallaMatrix(
  coords: LatLng[],
  mode: TransportMode,
): Promise<RoutingOutcome<MatrixResult>> {
  const n = coords.length;
  const rowChunkSize = Math.max(1, Math.floor(VALHALLA_MAX_MATRIX_PAIRS / n));
  let lastWarning: string | undefined;

  for (let attempt = 0; attempt < VALHALLA_RADIUS_LADDER.length; attempt++) {
    const radius = VALHALLA_RADIUS_LADDER[attempt]!;
    const allTargets = coords.map((c) => ({ lat: c.lat, lon: c.lng, radius }));

    const durations: (number | null)[][] = [];
    const distances: (number | null)[][] = [];
    let failed: { kind: "no_path" | "unavailable"; message?: string } | null = null;
    let shouldRetryRadius = false;

    for (let start = 0; start < n; start += rowChunkSize) {
      const end = Math.min(start + rowChunkSize, n);
      const sources = allTargets.slice(start, end);

      const res = await fetchJsonWithTimeout<ValhallaMatrixResponse>(
        `${VALHALLA_URL}/sources_to_targets`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sources,
            targets: allTargets,
            costing: mode,
            units: "kilometers",
          }),
        },
        15_000,
      );

      if (!res.ok) {
        if (isValhallaSnapError(res.bodyText)) {
          if (attempt < VALHALLA_RADIUS_LADDER.length - 1) {
            lastWarning = `Một số điểm ghim cách xa đường đi; đã tự động nới bán kính bắt đường lên ${VALHALLA_RADIUS_LADDER[attempt + 1]} m.`;
            shouldRetryRadius = true;
            break;
          }
          failed = {
            kind: "no_path",
            message:
              "Không tìm thấy đường nối giữa các điểm đã chọn (có thể điểm ghim nằm trong sân bay, khu cấm hoặc bị tách biệt đường bộ).",
          };
          break;
        }
        failed = { kind: "unavailable" };
        break;
      }

      const rows = res.data.sources_to_targets;
      if (!rows || rows.length !== sources.length) {
        failed = { kind: "unavailable" };
        break;
      }

      for (const row of rows) {
        durations.push(row.map((cell) => (typeof cell.time === "number" ? cell.time : null)));
        distances.push(
          row.map((cell) => (typeof cell.distance === "number" ? cell.distance * 1000 : null)),
        );
      }
    }

    if (shouldRetryRadius) continue;
    if (failed) return { ok: false, kind: failed.kind, message: failed.message };

    if (hasIsolatedNode(durations) && attempt < VALHALLA_RADIUS_LADDER.length - 1) {
      lastWarning = `Một số điểm ghim cách xa đường đi; đã tự động nới bán kính bắt đường lên ${VALHALLA_RADIUS_LADDER[attempt + 1]} m.`;
      continue;
    }

    return {
      ok: true,
      data: {
        engine: "valhalla",
        isFallback: false,
        warning: attempt > 0 ? lastWarning : undefined,
        durations,
        distances,
      },
    };
  }

  return { ok: false, kind: "no_path" };
}

// FOSSGIS Valhalla enforces locations.length <= 10 per /route call (error_code 150).
const VALHALLA_MAX_ROUTE_LOCATIONS = 10;

export async function fetchValhallaRoute(
  coords: LatLng[],
  mode: TransportMode,
  roundTrip: boolean,
): Promise<RoutingOutcome<RouteResult>> {
  const effectiveCoords = roundTrip ? [...coords, coords[0]!] : coords;
  let lastWarning: string | undefined;

  for (let attempt = 0; attempt < VALHALLA_RADIUS_LADDER.length; attempt++) {
    const radius = VALHALLA_RADIUS_LADDER[attempt]!;
    const allLegs: RouteLeg[] = [];
    let totalDistanceMeters = 0;
    let totalDurationSeconds = 0;
    let shouldRetryRadius = false;
    let failed: { kind: "no_path" | "unavailable"; message?: string } | null = null;

    let start = 0;
    while (start < effectiveCoords.length - 1) {
      const end = Math.min(start + VALHALLA_MAX_ROUTE_LOCATIONS - 1, effectiveCoords.length - 1);
      const chunkCoords = effectiveCoords.slice(start, end + 1);

      const res = await fetchJsonWithTimeout<ValhallaRouteResponse>(
        `${VALHALLA_URL}/route`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            locations: chunkCoords.map((c) => ({ lat: c.lat, lon: c.lng, radius })),
            costing: mode,
            directions_options: { language: "vi-VN", units: "kilometers" },
          }),
        },
        15_000,
      );

      if (!res.ok) {
        if (isValhallaSnapError(res.bodyText)) {
          if (attempt < VALHALLA_RADIUS_LADDER.length - 1) {
            lastWarning = `Một số điểm ghim cách xa đường đi; đã nới bán kính bắt đường lên ${VALHALLA_RADIUS_LADDER[attempt + 1]} m.`;
            shouldRetryRadius = true;
            break;
          }
          failed = {
            kind: "no_path",
            message:
              "Không tìm thấy tuyến đường hợp lệ nối các điểm đã chọn (có thể điểm ghim nằm trong sân bay, khu cấm hoặc khu vực không có đường bộ).",
          };
          break;
        }
        failed = { kind: "unavailable" };
        break;
      }

      const parsedChunk = parseValhallaRouteResponse(res.data, false);
      if (!parsedChunk) {
        failed = { kind: "unavailable" };
        break;
      }

      for (const leg of parsedChunk.legs) {
        const globalFrom = start + leg.fromIndex;
        const globalTo =
          roundTrip && globalFrom + 1 === effectiveCoords.length - 1
            ? 0
            : globalFrom + 1;
        allLegs.push({
          ...leg,
          fromIndex: globalFrom,
          toIndex: globalTo,
        });
      }
      totalDistanceMeters += parsedChunk.totalDistanceMeters;
      totalDurationSeconds += parsedChunk.totalDurationSeconds;

      if (end === effectiveCoords.length - 1) break;
      start = end;
    }

    if (shouldRetryRadius) continue;
    if (failed) return { ok: false, kind: failed.kind, message: failed.message };

    return {
      ok: true,
      data: {
        engine: "valhalla",
        isFallback: false,
        warning: attempt > 0 ? lastWarning : undefined,
        totalDistanceMeters,
        totalDurationSeconds,
        legs: allLegs,
        isRoundTrip: roundTrip,
      },
    };
  }

  return { ok: false, kind: "no_path" };
}

// ==================== OSRM Helpers ====================

interface OsrmTableResponse {
  code?: string;
  durations?: (number | null)[][];
  distances?: (number | null)[][];
}

interface OsrmStep {
  name?: string;
  distance?: number;
  duration?: number;
  geometry?: { coordinates?: [number, number][] };
  maneuver?: { type?: string; modifier?: string; exit?: number };
}

interface OsrmLeg {
  distance: number;
  duration: number;
  steps?: OsrmStep[];
}

interface OsrmRouteResponse {
  code?: string;
  routes?: {
    distance: number;
    duration: number;
    geometry?: { coordinates?: [number, number][] };
    legs?: OsrmLeg[];
  }[];
}

const MODIFIER_VI: Record<string, string> = {
  uturn: "quay đầu",
  "sharp right": "rẽ gắt phải",
  right: "rẽ phải",
  "slight right": "chếch phải",
  straight: "đi thẳng",
  "slight left": "chếch trái",
  left: "rẽ trái",
  "sharp left": "rẽ gắt trái",
};

export function formatOsrmStepVi(step: OsrmStep): string {
  const type = step.maneuver?.type?.toLowerCase() ?? "";
  const modRaw = step.maneuver?.modifier?.toLowerCase() ?? "";
  const mod = MODIFIER_VI[modRaw] ?? modRaw;
  const street = step.name?.trim();
  const onto = street ? ` vào ${street}` : "";

  switch (type) {
    case "depart":
      return `Xuất phát${mod ? ` ${mod}` : ""}${onto}.`;
    case "turn":
      return `${mod ? mod[0]!.toUpperCase() + mod.slice(1) : "Rẽ"}${onto}.`;
    case "continue":
      return `Tiếp tục đi thẳng${onto}.`;
    case "new name":
      return `Tiếp tục${onto}.`;
    case "roundabout":
    case "rotary": {
      const exit = step.maneuver?.exit;
      return `Đi vào vòng xuyến${exit ? `, rẽ lối ra thứ ${exit}` : ""}${onto}.`;
    }
    case "arrive":
      return `Đến điểm dừng${street ? `: ${street}` : ""}.`;
    case "merge":
      return `Nhập làn${mod ? ` ${mod}` : ""}${onto}.`;
    case "fork":
      return `Theo nhánh đường${mod ? ` ${mod}` : ""}${onto}.`;
    case "end of road":
      return `Cuối đường, ${mod || "rẽ"}${onto}.`;
    default:
      return `${mod ? mod[0]!.toUpperCase() + mod.slice(1) : "Tiếp tục di chuyển"}${onto}.`;
  }
}

export async function fetchOsrmMatrix(
  coords: LatLng[],
  mode: TransportMode,
  engine: "fossgis_osrm" | "osrm_demo",
): Promise<MatrixResult | null> {
  // Never route motorbikes via car/bike OSRM fallback (avoids illegal expressways / wrong speed)
  if (mode === "motor_scooter") return null;
  if (engine === "osrm_demo" && mode !== "auto") return null;

  const baseUrl =
    engine === "osrm_demo"
      ? OSRM_DEMO_CAR_URL
      : FOSSGIS_OSRM_URLS[mode === "auto" ? "car" : mode === "bicycle" ? "bike" : "foot"];
  const coordStr = coords.map((c) => `${c.lng},${c.lat}`).join(";");
  const url = `${baseUrl}/table/v1/driving/${coordStr}?annotations=duration,distance`;

  const res = await fetchJsonWithTimeout<OsrmTableResponse>(url, {}, 12_000);
  if (!res.ok || res.data.code !== "Ok" || !res.data.durations) return null;

  const distances =
    res.data.distances ??
    res.data.durations.map((row) => row.map((v) => (v === null ? null : 0)));

  return {
    engine,
    isFallback: true,
    warning:
      engine === "osrm_demo"
        ? "Đang dùng máy chủ dự phòng OSRM Demo (chỉ hỗ trợ ô tô); kết quả không được lưu cache CDN."
        : "Đang dùng máy chủ dự phòng FOSSGIS OSRM vì Valhalla tạm gián đoạn.",
    durations: res.data.durations,
    distances,
  };
}

export async function fetchOsrmRoute(
  coords: LatLng[],
  mode: TransportMode,
  roundTrip: boolean,
  engine: "fossgis_osrm" | "osrm_demo",
): Promise<RouteResult | null> {
  if (mode === "motor_scooter") return null;
  if (engine === "osrm_demo" && mode !== "auto") return null;

  const baseUrl =
    engine === "osrm_demo"
      ? OSRM_DEMO_CAR_URL
      : FOSSGIS_OSRM_URLS[mode === "auto" ? "car" : mode === "bicycle" ? "bike" : "foot"];
  const effectiveCoords = roundTrip ? [...coords, coords[0]!] : coords;
  const coordStr = effectiveCoords.map((c) => `${c.lng},${c.lat}`).join(";");
  const url = `${baseUrl}/route/v1/driving/${coordStr}?overview=full&geometries=geojson&steps=true`;

  const res = await fetchJsonWithTimeout<OsrmRouteResponse>(url, {}, 12_000);
  const route = res.ok && res.data.code === "Ok" ? res.data.routes?.[0] : undefined;
  if (!route) return null;

  const legs: RouteLeg[] = (route.legs ?? []).map((leg, i) => {
    const legCoords: [number, number][] = [];
    const instructions: DirectionStep[] = [];
    for (const step of leg.steps ?? []) {
      const pts = step.geometry?.coordinates ?? [];
      for (let p = 0; p < pts.length; p++) {
        // Avoid duplicating consecutive seam vertices
        const pt = pts[p]!;
        const last = legCoords[legCoords.length - 1];
        if (!last || last[0] !== pt[0] || last[1] !== pt[1]) {
          legCoords.push([pt[0], pt[1]]);
        }
      }
      instructions.push({
        instruction: formatOsrmStepVi(step),
        distanceMeters: step.distance ?? 0,
        durationSeconds: step.duration ?? 0,
        streetName: step.name || undefined,
      });
    }

    return {
      fromIndex: i,
      toIndex: roundTrip && i === (route.legs?.length ?? 0) - 1 ? 0 : i + 1,
      distanceMeters: leg.distance ?? 0,
      durationSeconds: leg.duration ?? 0,
      coordinates:
        legCoords.length >= 2
          ? legCoords
          : (route.geometry?.coordinates ?? []).map((pt) => [pt[0], pt[1]]),
      instructions,
    };
  });

  return {
    engine,
    isFallback: true,
    warning:
      engine === "osrm_demo"
        ? "Đang dùng máy chủ dự phòng OSRM Demo (chỉ hỗ trợ ô tô)."
        : "Đang dùng máy chủ dự phòng FOSSGIS OSRM vì Valhalla tạm gián đoạn.",
    totalDistanceMeters: route.distance ?? 0,
    totalDurationSeconds: route.duration ?? 0,
    legs,
    isRoundTrip: roundTrip,
  };
}

export async function getMatrixWithPolicy(
  coords: LatLng[],
  mode: TransportMode,
): Promise<MatrixResult | { error: string; status: number }> {
  const valhalla = await fetchValhallaMatrix(coords, mode);
  if (valhalla.ok) return valhalla.data;
  if (valhalla.kind === "no_path") {
    return {
      error:
        valhalla.message ||
        "Không tìm thấy đường bộ nối các điểm đã chọn. Vui lòng kiểm tra lại vị trí ghim.",
      status: 422,
    };
  }

  if (mode === "motor_scooter") {
    return {
      error:
        "Máy chủ định tuyến Xe máy (Valhalla) hiện tạm gián đoạn. Để tránh dẫn xe máy vào đường cao tốc cấm xe hai bánh, ứng dụng không tự chuyển sang đường ô tô. Vui lòng thử lại sau ít phút hoặc tạm chuyển sang chế độ Ô tô.",
      status: 502,
    };
  }

  const fossgis = await fetchOsrmMatrix(coords, mode, "fossgis_osrm");
  if (fossgis) return fossgis;

  if (mode === "auto") {
    const demo = await fetchOsrmMatrix(coords, mode, "osrm_demo");
    if (demo) return demo;
  }

  return {
    error: "Không thể kết nối máy chủ tính ma trận đường đi. Vui lòng thử lại sau.",
    status: 502,
  };
}

export async function getRouteWithPolicy(
  coords: LatLng[],
  mode: TransportMode,
  roundTrip: boolean,
  pinnedEngine?: RoutingEngine,
): Promise<RouteResult | { error: string; status: number }> {
  if (pinnedEngine) {
    if (pinnedEngine === "valhalla") {
      const r = await fetchValhallaRoute(coords, mode, roundTrip);
      if (r.ok) return r.data;
      if (r.kind === "no_path") {
        return {
          error: r.message || "Không tìm thấy tuyến đường hợp lệ nối các điểm đã chọn.",
          status: 422,
        };
      }
      return {
        error: "Máy chủ Valhalla vừa gián đoạn khi vẽ tuyến khớp với ma trận tối ưu. Vui lòng thử lại.",
        status: 502,
      };
    }
    const r = await fetchOsrmRoute(coords, mode, roundTrip, pinnedEngine);
    if (r) return r;
    return {
      error: `Máy chủ ${pinnedEngine} không phản hồi khi vẽ tuyến khớp với ma trận tối ưu.`,
      status: 502,
    };
  }

  const valhalla = await fetchValhallaRoute(coords, mode, roundTrip);
  if (valhalla.ok) return valhalla.data;
  if (valhalla.kind === "no_path") {
    return {
      error: rFallbackNoPathMessage(valhalla.message),
      status: 422,
    };
  }

  if (mode === "motor_scooter") {
    return {
      error:
        "Máy chủ định tuyến Xe máy (Valhalla) hiện tạm gián đoạn. Để tránh dẫn xe máy vào cao tốc, ứng dụng không tự chuyển sang đường ô tô.",
      status: 502,
    };
  }

  const fossgis = await fetchOsrmRoute(coords, mode, roundTrip, "fossgis_osrm");
  if (fossgis) return fossgis;

  if (mode === "auto") {
    const demo = await fetchOsrmRoute(coords, mode, roundTrip, "osrm_demo");
    if (demo) return demo;
  }

  return {
    error: "Không thể kết nối máy chủ chỉ đường. Vui lòng thử lại sau.",
    status: 502,
  };
}

function rFallbackNoPathMessage(msg?: string): string {
  return (
    msg ||
    "Không tìm thấy tuyến đường hợp lệ nối các điểm đã chọn. Vui lòng kiểm tra lại vị trí ghim."
  );
}
