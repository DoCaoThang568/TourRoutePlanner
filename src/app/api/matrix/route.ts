import { jsonError, jsonWithCache } from "@/lib/server/http";
import { getMatrixWithPolicy, parseCoordsParam } from "@/lib/server/routing";
import type { TransportMode } from "@/types/trip";

const VALID_MODES = new Set<TransportMode>([
  "motor_scooter",
  "auto",
  "bicycle",
  "pedestrian",
]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const modeParam = (searchParams.get("mode") ?? "motor_scooter") as TransportMode;
  if (!VALID_MODES.has(modeParam)) {
    return jsonError("Phương tiện không hợp lệ.", 400);
  }

  const coords = parseCoordsParam(searchParams.get("coords"), 20);
  if (!coords) {
    return jsonError("Cần từ 2 đến 20 tọa độ hợp lệ (lat,lng;lat,lng).", 400);
  }

  const result = await getMatrixWithPolicy(coords, modeParam);
  if ("error" in result) {
    return jsonError(result.error, result.status);
  }

  // Only cache primary (non-fallback) results on Vercel CDN
  return jsonWithCache(result, !result.isFallback);
}
