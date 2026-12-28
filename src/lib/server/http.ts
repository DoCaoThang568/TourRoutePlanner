import { NextResponse } from "next/server";

export const APP_USER_AGENT =
  "TourRoutePlanner/2.0 (https://github.com/DoCaoThang568/TourRoutePlanner)";

export const APP_CLIENT_ID = "tour-route-planner-v2";

export const CACHE_PRIMARY =
  "public, s-maxage=86400, stale-while-revalidate=604800";

export const CACHE_NO_STORE = "no-store";

export function jsonWithCache<T>(
  data: T,
  cacheable: boolean,
  status = 200,
): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": cacheable ? CACHE_PRIMARY : CACHE_NO_STORE,
    },
  });
}

export function jsonError(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json(
    { error: message, ...extra },
    {
      status,
      headers: {
        "Cache-Control": CACHE_NO_STORE,
      },
    },
  );
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000,
): Promise<{ ok: true; data: T; status: number } | { ok: false; status: number; bodyText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = new Headers(init.headers);
    if (!headers.has("User-Agent")) {
      headers.set("User-Agent", APP_USER_AGENT);
    }
    if (!headers.has("X-Client-Id")) {
      headers.set("X-Client-Id", APP_CLIENT_ID);
    }

    const res = await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      return { ok: false, status: res.status, bodyText };
    }

    const data = (await res.json()) as T;
    return { ok: true, data, status: res.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    return { ok: false, status: 504, bodyText: msg };
  } finally {
    clearTimeout(timer);
  }
}
