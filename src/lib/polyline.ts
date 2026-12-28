/**
 * Decodes a Google-encoded polyline string into GeoJSON coordinate pairs [lng, lat].
 * - Valhalla uses precision 6.
 * - OSRM defaults to precision 5.
 */
export function decodePolyline(
  encoded: string,
  precision: 5 | 6 = 6,
): [number, number][] {
  if (!encoded) return [];

  const factor = Math.pow(10, precision);
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;

    do {
      if (index >= encoded.length) return coords;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    shift = 0;
    result = 0;

    do {
      if (index >= encoded.length) return coords;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    coords.push([lng / factor, lat / factor]);
  }

  return coords;
}

function encodeSigned(value: number): string {
  let shifted = value < 0 ? ~(value << 1) : value << 1;
  let out = "";
  while (shifted >= 0x20) {
    out += String.fromCharCode((0x20 | (shifted & 0x1f)) + 63);
    shifted >>= 5;
  }
  out += String.fromCharCode(shifted + 63);
  return out;
}

/**
 * Encodes GeoJSON coordinate pairs [lng, lat] into a polyline string.
 */
export function encodePolyline(
  coords: [number, number][],
  precision: 5 | 6 = 6,
): string {
  const factor = Math.pow(10, precision);
  let lastLat = 0;
  let lastLng = 0;
  let result = "";

  for (const [lng, lat] of coords) {
    const iLat = Math.round(lat * factor);
    const iLng = Math.round(lng * factor);
    result += encodeSigned(iLat - lastLat);
    result += encodeSigned(iLng - lastLng);
    lastLat = iLat;
    lastLng = iLng;
  }

  return result;
}
