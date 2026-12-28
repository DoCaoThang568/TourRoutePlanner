import type { PlaceCategory, TransportMode, TspMode } from "@/types/trip";

export const ROUTE_COLORS = [
  "#0e7490", // Cyan-700
  "#c2410c", // Orange-700
  "#047857", // Emerald-700
  "#7c3aed", // Violet-600
  "#be123c", // Rose-700
  "#1d4ed8", // Blue-700
  "#a16207", // Amber-700
  "#0f766e", // Teal-700
] as const;

export const TRANSPORT_MODES: Record<
  TransportMode,
  {
    label: string;
    shortLabel: string;
    googleMapsMode: "two-wheeler" | "driving" | "bicycling" | "walking";
    osrmProfile?: "car" | "bike" | "foot";
    note: string;
  }
> = {
  motor_scooter: {
    label: "Xe máy",
    shortLabel: "Xe máy",
    googleMapsMode: "two-wheeler",
    note: "Ưu tiên đường hợp lệ cho xe máy, né cao tốc (không tính kẹt xe).",
  },
  auto: {
    label: "Ô tô",
    shortLabel: "Ô tô",
    googleMapsMode: "driving",
    osrmProfile: "car",
    note: "Tính theo mạng lưới ô tô (thời gian ước tính, không tính kẹt xe).",
  },
  bicycle: {
    label: "Xe đạp",
    shortLabel: "Xe đạp",
    googleMapsMode: "bicycling",
    osrmProfile: "bike",
    note: "Ưu tiên đường phù hợp cho xe đạp.",
  },
  pedestrian: {
    label: "Đi bộ",
    shortLabel: "Đi bộ",
    googleMapsMode: "walking",
    osrmProfile: "foot",
    note: "Tối ưu cho người đi bộ, qua phố đi bộ & ngõ ngắn.",
  },
};

export const TSP_MODES: Record<
  TspMode,
  { label: string; description: string }
> = {
  open_start: {
    label: "Mở điểm cuối",
    description: "Cố định điểm #1, tự chọn thứ tự & điểm kết thúc ngắn nhất.",
  },
  fixed_ends: {
    label: "Khóa đầu & cuối",
    description: "Cố định điểm #1 và điểm cuối, tối ưu các điểm ở giữa.",
  },
  round_trip: {
    label: "Khứ hồi",
    description: "Xuất phát từ điểm #1, đi qua tất cả rồi quay về #1.",
  },
};

export const PLACE_CATEGORIES: Record<
  PlaceCategory,
  { label: string; badgeClass: string }
> = {
  sightseeing: {
    label: "Tham quan",
    badgeClass:
      "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-800",
  },
  food: {
    label: "Ẩm thực",
    badgeClass:
      "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800",
  },
  hotel: {
    label: "Lưu trú",
    badgeClass:
      "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800",
  },
  checkin: {
    label: "Check-in",
    badgeClass:
      "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800",
  },
  transit: {
    label: "Di chuyển",
    badgeClass:
      "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
  },
  other: {
    label: "Khác",
    badgeClass:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800",
  },
};

export const STAY_PRESETS = [30, 60, 90, 120] as const;

export const DEFAULT_CENTER: [number, number] = [105.8342, 21.0278]; // [lng, lat] Hanoi
export const DEFAULT_ZOOM = 5.5;
export const MAX_AI_GEOCODE_DISTANCE_KM = 35;
export const LATE_WARNING_MINUTES = 22 * 60; // 22:00
