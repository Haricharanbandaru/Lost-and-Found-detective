interface RateLimitBucket {
  timestamps: number[];
  expiresAt: number;
}

const MAX_RATE_LIMIT_BUCKETS = 2000;
const PRUNE_EVERY_N_CHECKS = 100;
const buckets = new Map<string, RateLimitBucket>();
let checkCounter = 0;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

function pruneExpiredAndEvictOldest(now: number): void {
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.expiresAt <= now) {
      buckets.delete(key);
    }
  }
  while (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (!oldestKey) {
      break;
    }
    buckets.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  options: { limit: number; windowMs: number; nowMs?: number } = {
    limit: 30,
    windowMs: 60_000,
  },
): RateLimitResult {
  const now = options.nowMs ?? Date.now();
  checkCounter += 1;
  if (checkCounter % PRUNE_EVERY_N_CHECKS === 0 || buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
    pruneExpiredAndEvictOldest(now);
  }

  const cutoff = now - options.windowMs;
  const existing = buckets.get(key) ?? { timestamps: [], expiresAt: now + options.windowMs };
  const recent = existing.timestamps.filter((t) => t > cutoff);

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    buckets.delete(key);
    buckets.set(key, { timestamps: recent, expiresAt: now + options.windowMs });
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  buckets.delete(key);
  buckets.set(key, { timestamps: recent, expiresAt: now + options.windowMs });
  return {
    allowed: true,
    remaining: Math.max(0, options.limit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function getClientRateLimitKey(headers: Headers, scope: string): string {
  const rawForwarded = headers.get("x-forwarded-for");
  if (rawForwarded) {
    const parts = rawForwarded
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    // Trust the rightmost entry appended by Cloud Run's proxy rather than spoofable left headers.
    const proxyAppendedIp = parts[parts.length - 1];
    if (proxyAppendedIp) {
      return `${scope}:${proxyAppendedIp}`;
    }
  }
  const realIp = headers.get("x-real-ip")?.trim();
  return `${scope}:${realIp || "local"}`;
}

export function getRateLimiterBucketCountForTests(): number {
  return buckets.size;
}

export function resetRateLimiterForTests(): void {
  buckets.clear();
  checkCounter = 0;
}
