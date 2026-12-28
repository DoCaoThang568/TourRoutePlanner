import { fetchJsonWithTimeout, jsonError, jsonWithCache } from "@/lib/server/http";
import { acquireNominatimSlot } from "@/lib/server/rate-limit";
import type { PlaceSearchResult } from "@/types/trip";

const PHOTON_URL = (
  process.env.PHOTON_URL?.trim() || "https://photon.komoot.io"
).replace(/\/+$/, "");

const NOMINATIM_URL = (
  process.env.NOMINATIM_URL?.trim() || "https://nominatim.openstreetmap.org"
).replace(/\/+$/, "");

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

interface NominatimItem {
  osm_type?: string;
  osm_id?: number;
  place_id?: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  address?: Record<string, string>;
}

function mapPhotonFeature(f: PhotonFeature): PlaceSearchResult | null {
  const coords = f.geometry?.coordinates;
  const props = f.properties;
  if (!coords || coords.length < 2 || !props) return null;

  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const name =
    props.name?.trim() ||
    [props.housenumber, props.street].filter(Boolean).join(" ").trim() ||
    props.city ||
    props.state;
  if (!name) return null;

  const addressParts = [
    [props.housenumber, props.street].filter(Boolean).join(" ").trim(),
    props.district,
    props.city || props.county,
    props.state,
    props.country,
  ].filter((part): part is string => Boolean(part && part.trim() && part.trim() !== name));

  const placeId =
    props.osm_type && props.osm_id
      ? `${props.osm_type}${props.osm_id}`
      : `photon_${lat.toFixed(5)}_${lng.toFixed(5)}`;

  return {
    placeId,
    name,
    address: [...new Set(addressParts)].join(", "),
    lat,
    lng,
    source: "photon",
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 160) {
    return jsonError("Từ khóa tìm kiếm cần dài từ 2 đến 160 ký tự.", 400);
  }

  const latRaw = searchParams.get("lat");
  const lonRaw = searchParams.get("lon");
  const lat = latRaw !== null ? Number(latRaw) : null;
  const lon = lonRaw !== null ? Number(lonRaw) : null;
  const hasBias =
    lat !== null &&
    lon !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180;

  // Autocomplete MUST only hit Photon — never Nominatim per keystroke.
  const allowNominatimFallback = searchParams.get("fallback") === "nominatim";

  const photonParams = new URLSearchParams({
    q,
    limit: "8",
    // Default bias toward Vietnam when user hasn't picked a city
    lat: String(hasBias ? lat : 16.0544),
    lon: String(hasBias ? lon : 108.2022),
  });

  const photonRes = await fetchJsonWithTimeout<PhotonResponse>(
    `${PHOTON_URL}/api/?${photonParams.toString()}`,
    {},
    8_000,
  );

  if (photonRes.ok && Array.isArray(photonRes.data.features)) {
    const mapped = photonRes.data.features
      .map(mapPhotonFeature)
      .filter((item): item is PlaceSearchResult => item !== null);
    if (mapped.length > 0 || !allowNominatimFallback) {
      return jsonWithCache({ results: mapped, source: "photon" }, true);
    }
  }

  if (!allowNominatimFallback) {
    return jsonError(
      "Máy chủ tìm kiếm địa điểm (Photon) tạm gián đoạn. Nhấn Enter để thử lại.",
      502,
    );
  }

  // Explicit submit fallback to Nominatim (throttled to <= 1 req / 1.1s)
  const slot = await acquireNominatimSlot();
  if (!slot) {
    return jsonError("Hệ thống đang bận tìm kiếm, vui lòng thử lại sau 1 giây.", 429);
  }

  const nomParams = new URLSearchParams({
    q,
    format: "json",
    addressdetails: "1",
    limit: "8",
    countrycodes: "vn",
    "accept-language": "vi",
  });

  const nomRes = await fetchJsonWithTimeout<NominatimItem[]>(
    `${NOMINATIM_URL}/search?${nomParams.toString()}`,
    {},
    10_000,
  );

  if (!nomRes.ok || !Array.isArray(nomRes.data)) {
    return jsonError("Không thể tìm thấy địa điểm lúc này.", 502);
  }

  const results: PlaceSearchResult[] = nomRes.data.map((item) => {
    const display = item.display_name ?? q;
    const firstComma = display.indexOf(",");
    const name =
      item.name?.trim() ||
      (firstComma > 0 ? display.slice(0, firstComma).trim() : display);
    const address =
      firstComma > 0 ? display.slice(firstComma + 1).trim() : display;
    const placeId =
      item.osm_type && item.osm_id
        ? `${item.osm_type[0]?.toUpperCase() ?? "N"}${item.osm_id}`
        : `nominatim_${item.place_id ?? `${item.lat}_${item.lon}`}`;

    return {
      placeId,
      name,
      address,
      lat: Number(item.lat),
      lng: Number(item.lon),
      source: "nominatim",
    };
  });

  // Fallback results are intentionally marked no-store so CDN doesn't pin degraded state
  return jsonWithCache({ results, source: "nominatim" }, false);
}
