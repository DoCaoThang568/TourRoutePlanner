import { fetchJsonWithTimeout, jsonError, jsonWithCache } from "@/lib/server/http";
import { acquireNominatimSlot } from "@/lib/server/rate-limit";
import type { PlaceSearchResult } from "@/types/trip";

const NOMINATIM_URL = (
  process.env.NOMINATIM_URL?.trim() || "https://nominatim.openstreetmap.org"
).replace(/\/+$/, "");

interface NominatimReverseResponse {
  error?: string;
  osm_type?: string;
  osm_id?: number;
  place_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  address?: Record<string, string>;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return jsonError("Tọa độ lat/lon không hợp lệ.", 400);
  }

  // Round to 5 decimals (~1.1m) for better CDN cache hit ratio
  const rLat = lat.toFixed(5);
  const rLon = lon.toFixed(5);

  const slot = await acquireNominatimSlot();
  if (!slot) {
    return jsonError("Vui lòng chờ khoảng 1 giây rồi bấm lại bản đồ.", 429);
  }

  const params = new URLSearchParams({
    lat: rLat,
    lon: rLon,
    format: "json",
    addressdetails: "1",
    zoom: "18",
    "accept-language": "vi",
  });

  const res = await fetchJsonWithTimeout<NominatimReverseResponse>(
    `${NOMINATIM_URL}/reverse?${params.toString()}`,
    {},
    10_000,
  );

  if (!res.ok || res.data.error) {
    return jsonError("Không tra được địa chỉ tại vị trí này.", 404);
  }

  const d = res.data;
  const addr = d.address ?? {};
  const display = d.display_name ?? `${rLat}, ${rLon}`;
  const name =
    d.name?.trim() ||
    addr.amenity ||
    addr.tourism ||
    addr.shop ||
    (addr.house_number && addr.road ? `${addr.house_number} ${addr.road}` : addr.road) ||
    (display.includes(",") ? display.split(",")[0]!.trim() : display);

  const addressParts = [
    addr.house_number && addr.road ? `${addr.house_number} ${addr.road}` : addr.road,
    addr.suburb || addr.quarter || addr.neighbourhood,
    addr.city_district || addr.county || addr.town,
    addr.city || addr.state,
    addr.country,
  ].filter((p): p is string => Boolean(p && p.trim()));

  const result: PlaceSearchResult = {
    placeId:
      d.osm_type && d.osm_id
        ? `${d.osm_type[0]?.toUpperCase() ?? "N"}${d.osm_id}`
        : `nominatim_${d.place_id ?? `${rLat}_${rLon}`}`,
    name,
    address: addressParts.length > 0 ? [...new Set(addressParts)].join(", ") : display,
    lat: d.lat ? Number(d.lat) : Number(rLat),
    lng: d.lon ? Number(d.lon) : Number(rLon),
    source: "nominatim",
  };

  return jsonWithCache({ result }, true);
}
