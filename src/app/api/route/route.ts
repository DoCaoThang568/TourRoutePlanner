import { jsonError, jsonWithCache } from "@/lib/server/http";
import { getRouteWithPolicy, parseCoordsParam } from "@/lib/server/routing";
import type { RoutingEngine, TransportMode } from "@/types/trip";

const VALID_MODES = new Set<TransportMode>([
  "motor_scooter",
  "auto",
  "bicycle",
  "pedestrian",
]);

const VALID_ENGINES = new Set<RoutingEngine>([
  "valhalla",
  "fossgis_osrm",
  "osrm_demo",
]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const modeParam = (searchParams.get("mode") ?? "motor_scooter") as TransportMode;
  if (!VALID_MODES.has(modeParam)) {
    return jsonError("Phương tiện không hợp lệ.", 400);
  }

  const coords = parseCoordsParam(searchParams.get("coords"), 25);
  if (!coords) {
    return jsonError("Cần từ 2 đến 25 tọa độ hợp lệ (lat,lng;lat,lng).", 400);
  }

  const roundTrip = searchParams.get("roundTrip") === "1";
  const engineParam = searchParams.get("engine");
  let pinnedEngine: RoutingEngine | undefined;
  if (engineParam) {
    if (!VALID_ENGINES.has(engineParam as RoutingEngine)) {
      return jsonError("Tham số engine không hợp lệ.", 400);
    }
    pinnedEngine = engineParam as RoutingEngine;
  }

  const result = await getRouteWithPolicy(coords, modeParam, roundTrip, pinnedEngine);
  if ("error" in result) {
    return jsonError(result.error, result.status);
  }

  // Only cache primary (non-fallback) results on Vercel CDN
  return jsonWithCache(result, !result.isFallback);
}
