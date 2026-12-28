export type TransportMode = "motor_scooter" | "auto" | "bicycle" | "pedestrian";

export type TspMode = "open_start" | "fixed_ends" | "round_trip";

export type PlaceCategory =
  | "sightseeing"
  | "food"
  | "hotel"
  | "checkin"
  | "transit"
  | "other";

export type RoutingEngine = "valhalla" | "fossgis_osrm" | "osrm_demo";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Stop {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  stayMinutes: number;
  costVnd: number;
  category: PlaceCategory;
  note: string;
  placeId?: string;
  /** True when AI-generated place could not be confidently matched on OSM within 35 km. */
  approxLocation?: boolean;
}

export interface DayPlan {
  id: string;
  label: string;
  /** 24h format "HH:MM", e.g. "08:00". */
  startTime: string;
  stops: Stop[];
}

export interface Trip {
  id: string;
  version: 1;
  title: string;
  transportMode: TransportMode;
  tspMode: TspMode;
  days: DayPlan[];
  updatedAt: string;
}

export interface DirectionStep {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  streetName?: string;
}

export interface RouteLeg {
  fromIndex: number;
  toIndex: number;
  distanceMeters: number;
  durationSeconds: number;
  /** GeoJSON order: [lng, lat][] */
  coordinates: [number, number][];
  instructions: DirectionStep[];
}

export interface RouteResult {
  engine: RoutingEngine;
  isFallback: boolean;
  warning?: string;
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  legs: RouteLeg[];
  /** True when route ends back at stop 0. */
  isRoundTrip?: boolean;
}

export interface MatrixResult {
  engine: RoutingEngine;
  isFallback: boolean;
  warning?: string;
  /** Duration in seconds (null if unreachable by road). */
  durations: (number | null)[][];
  /** Distance in meters (null if unreachable by road). */
  distances: (number | null)[][];
}

export interface PlaceSearchResult {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  source: "photon" | "nominatim";
}
