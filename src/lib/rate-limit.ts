interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  options: { limit: number; windowMs: number; nowMs?: number } = {
    limit: 30,
    windowMs: 60_000,
  },
): RateLimitResult {
  const now = options.nowMs ?? Date.now();
  const cutoff = now - options.windowMs;
  const existing = buckets.get(key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((t) => t > cutoff);

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, options.limit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function getClientRateLimitKey(headers: Headers, scope: string): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = headers.get("x-real-ip")?.trim();
  const ip = forwarded || realIp || "local";
  return `${scope}:${ip}`;
}

export function resetRateLimiterForTests(): void {
  buckets.clear();
}
