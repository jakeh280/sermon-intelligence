import { createHmac } from "node:crypto";

const LIMITER_FETCH_OPTIONS = { cache: "no-store", redirect: "error" } as const;

function environmentSettings() {
  return {
    url: process.env.ABUSE_LIMITER_URL,
    secret: process.env.ABUSE_LIMITER_SECRET,
    required: process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview",
  };
}

function limiterUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password) throw Error("Invalid limiter URL");
  return url;
}

/** Checks authenticated Worker storage without consuming an analysis slot. */
export async function limiterHealth(
  settings = environmentSettings(),
  send: typeof fetch = fetch,
): Promise<boolean> {
  if (!settings.url || !settings.secret) return !settings.required;
  try {
    const url = limiterUrl(settings.url);
    if (!/^\/consume\/(production|preview)$/.test(url.pathname)) throw Error("Invalid limiter URL");
    url.pathname = url.pathname.replace("/consume/", "/health/");
    const response = await send(url, {
      headers: { Authorization: `Bearer ${settings.secret}` },
      signal: AbortSignal.timeout(5000),
      ...LIMITER_FETCH_OPTIONS,
    });
    if (!response.ok) {
      console.error("ABUSE_LIMITER_HEALTH_FAILED", { status: response.status });
      return false;
    }
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null && "healthy" in body && body.healthy === true;
  } catch (error) {
    console.error("ABUSE_LIMITER_HEALTH_FAILED", { reason: error instanceof Error ? error.name : "unknown_error" });
    return false;
  }
}

type LimitScope = "address" | "site";
type Result =
  | { allowed: true }
  | { allowed: false; status: 429; retryAfter: number; scope: LimitScope }
  | { allowed: false; status: 503; retryAfter: number };

function limiterUnavailable(details: { reason: string; status?: number }) {
  console.error("ABUSE_LIMITER_UNAVAILABLE", details);
  return { allowed: false, status: 503, retryAfter: 60 } as const;
}

export async function sharedRateLimit(
  ip: string,
  settings = environmentSettings(),
  send: typeof fetch = fetch,
): Promise<Result> {
  if (!settings.url || !settings.secret) {
    return settings.required ? limiterUnavailable({ reason: "missing_config" }) : { allowed: true };
  }
  try {
    const response = await send(limiterUrl(settings.url), {
      method: "POST",
      headers: { Authorization: `Bearer ${settings.secret}`, "Content-Type": "application/json" },
      // Cloudflare receives a keyed digest, never the visitor's raw IP or transcript.
      body: JSON.stringify({ ip: createHmac("sha256", settings.secret).update(ip).digest("hex") }),
      signal: AbortSignal.timeout(3000),
      ...LIMITER_FETCH_OPTIONS,
    });
    if (!response.ok) {
      // Status is safe to log. Bodies, headers and URLs can contain secrets.
      return limiterUnavailable({ reason: "http_error", status: response.status });
    }
    const result: unknown = await response.json();
    if (typeof result !== "object" || result === null || !("allowed" in result)) throw Error("Invalid limiter response");
    if (result.allowed === true) return { allowed: true };
    if (result.allowed === false && "retryAfter" in result && typeof result.retryAfter === "number" &&
        Number.isFinite(result.retryAfter) && result.retryAfter > 0) {
      // A Worker deployed before the scope field existed only ever meant this address.
      const scope: LimitScope = "scope" in result && result.scope === "site" ? "site" : "address";
      return { allowed: false, status: 429, retryAfter: Math.ceil(result.retryAfter), scope };
    }
    throw Error("Invalid limiter response");
  } catch (error) {
    return limiterUnavailable({
      reason: error instanceof Error ? error.name : "unknown_error",
    });
  }
}
