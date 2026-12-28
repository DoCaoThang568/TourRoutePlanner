/**
 * Distributed rate-limiting & Nominatim throttling via Upstash Redis REST API.
 *
 * Security rule for production:
 * - If Upstash Redis env vars are NOT set on production, the shared server
 *   GEMINI_API_KEY is automatically disabled and users must supply BYOK.
 * - For Nominatim (strict 1 req/s global policy), we space requests at least
 *   1,100 ms apart (~0.9 req/s).
 */

const NOMINATIM_MIN_INTERVAL_MS = 1100;
const AI_MAX_REQUESTS_PER_HOUR = 5;
const AI_WINDOW_SECONDS = 3600;

let localNominatimLastAt = 0;
const localAiCounters = new Map<string, { count: number; resetAt: number }>();

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

export function isUpstashConfigured(): boolean {
  return getUpstashConfig() !== null;
}

export function getAiServerMode(): {
  serverKeyEnabled: boolean;
  rateLimitMode: "upstash" | "dev" | "byok-only";
} {
  const hasServerKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasUpstash = isUpstashConfigured();
  const isProd = process.env.NODE_ENV === "production";

  if (!hasServerKey) {
    return { serverKeyEnabled: false, rateLimitMode: "byok-only" };
  }
  if (hasUpstash) {
    return { serverKeyEnabled: true, rateLimitMode: "upstash" };
  }
  if (isProd) {
    // Do not expose shared server Gemini key on production without distributed rate limiting
    return { serverKeyEnabled: false, rateLimitMode: "byok-only" };
  }
  return { serverKeyEnabled: true, rateLimitMode: "dev" };
}

async function upstashPipeline(commands: (string | number)[][]): Promise<unknown[] | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { result?: unknown }[];
    return rows.map((r) => r.result);
  } catch {
    return null;
  }
}

export async function checkAiRateLimit(ip: string): Promise<{
  allowed: boolean;
  remaining: number;
  retryAfterSeconds?: number;
}> {
  const key = `trp:ai:rl:${ip}`;

  if (isUpstashConfigured()) {
    const results = await upstashPipeline([
      ["INCR", key],
      ["TTL", key],
    ]);
    if (results) {
      const count = Number(results[0] ?? 1);
      let ttl = Number(results[1] ?? -1);
      if (ttl < 0) {
        await upstashPipeline([["EXPIRE", key, AI_WINDOW_SECONDS]]);
        ttl = AI_WINDOW_SECONDS;
      }
      if (count > AI_MAX_REQUESTS_PER_HOUR) {
        return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, ttl) };
      }
      return { allowed: true, remaining: Math.max(0, AI_MAX_REQUESTS_PER_HOUR - count) };
    }
  }

  // Development-only best-effort in-memory fallback
  const now = Date.now();
  const entry = localAiCounters.get(key);
  if (!entry || now > entry.resetAt) {
    localAiCounters.set(key, { count: 1, resetAt: now + AI_WINDOW_SECONDS * 1000 });
    return { allowed: true, remaining: AI_MAX_REQUESTS_PER_HOUR - 1 };
  }
  entry.count += 1;
  if (entry.count > AI_MAX_REQUESTS_PER_HOUR) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  return { allowed: true, remaining: AI_MAX_REQUESTS_PER_HOUR - entry.count };
}

/**
 * Ensures at least 1.1s spacing between Nominatim requests (~0.9 req/s).
 * Returns false if unable to acquire slot within maxWaitMs.
 */
export async function acquireNominatimSlot(maxWaitMs = 2800): Promise<boolean> {
  if (isUpstashConfigured()) {
    const cfg = getUpstashConfig()!;
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${cfg.url}/set/trp:nom:lock/1/PX/${NOMINATIM_MIN_INTERVAL_MS}/NX`, {
          method: "POST",
          headers: { Authorization: `Bearer ${cfg.token}` },
          cache: "no-store",
        });
        if (res.ok) {
          const json = (await res.json()) as { result?: string | null };
          if (json.result === "OK") return true;
        } else {
          break;
        }
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  const now = Date.now();
  const wait = Math.max(0, localNominatimLastAt + NOMINATIM_MIN_INTERVAL_MS - now);
  if (wait > maxWaitMs) return false;
  if (wait > 0) {
    await new Promise((r) => setTimeout(r, wait));
  }
  localNominatimLastAt = Date.now();
  return true;
}
