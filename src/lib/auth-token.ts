import crypto from "node:crypto";
import { z } from "zod";
import { getServerEnv } from "./env";

const DEFAULT_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

// Process-scoped fallback secret for zero-config local/test runs when AUTH_SECRET is unset.
const fallbackEphemeralSecret = crypto.randomBytes(32).toString("hex");

const tokenPayloadSchema = z.object({
  itemId: z.string().min(1),
  role: z.enum(["reporter", "claimant"]),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
});

export type AccessTokenPayload = z.infer<typeof tokenPayloadSchema>;

function resolveSigningSecret(explicitSecret?: string): string {
  if (explicitSecret && explicitSecret.length >= 16) {
    return explicitSecret;
  }
  const envSecret = getServerEnv().AUTH_SECRET;
  if (envSecret.length >= 16) {
    return envSecret;
  }
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    throw new Error("AUTH_SECRET (at least 16 characters) is required in production.");
  }
  return fallbackEphemeralSecret;
}

function signEncodedPayload(encodedPayload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

export function createAccessToken(
  input: {
    itemId: string;
    role: "reporter" | "claimant";
    ttlSeconds?: number;
    nowSeconds?: number;
  },
  secret?: string,
): string {
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = input.ttlSeconds ?? DEFAULT_TOKEN_TTL_SECONDS;
  const payload: AccessTokenPayload = {
    itemId: input.itemId,
    role: input.role,
    iat: nowSeconds,
    exp: nowSeconds + ttl,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signEncodedPayload(encoded, resolveSigningSecret(secret));
  return `${encoded}.${signature}`;
}

function decodeAndCheckExpiry(encoded: string, nowSeconds: number): AccessTokenPayload | null {
  try {
    const decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as unknown;
    const parsed = tokenPayloadSchema.safeParse(decoded);
    if (!parsed.success || parsed.data.exp < nowSeconds) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function verifyAccessToken(
  token: string,
  options: { nowSeconds?: number; secret?: string } = {},
): AccessTokenPayload | null {
  const [encoded, providedSig, extra] = token.split(".");
  if (!encoded || !providedSig || extra !== undefined) {
    return null;
  }

  const expectedSig = signEncodedPayload(encoded, resolveSigningSecret(options.secret));
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  return decodeAndCheckExpiry(encoded, nowSeconds);
}

export function extractBearerOrHeaderToken(headers: Headers): string | null {
  const directToken = headers.get("x-access-token")?.trim();
  if (directToken) {
    return directToken;
  }
  const authHeader = headers.get("authorization")?.trim();
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    return bearer.length > 0 ? bearer : null;
  }
  return null;
}

export function authorizeItemAccess(
  headers: Headers,
  allowedItemIds: string[],
  secret?: string,
): { ok: true; payload: AccessTokenPayload } | { ok: false; status: 401 | 403; error: string } {
  const token = extractBearerOrHeaderToken(headers);
  if (!token) {
    return { ok: false, status: 401, error: "Access token required for this record." };
  }
  const payload = verifyAccessToken(token, { secret });
  if (!payload) {
    return { ok: false, status: 401, error: "Invalid or expired access token." };
  }
  if (!allowedItemIds.includes(payload.itemId)) {
    return { ok: false, status: 403, error: "You are not authorized to access this record." };
  }
  return { ok: true, payload };
}

export function authorizeReviewerSecret(headers: Headers, explicitSecret?: string): boolean {
  const provided = headers.get("x-reviewer-secret")?.trim() ?? "";
  const expected = explicitSecret?.trim() || getServerEnv().REVIEWER_SECRET;
  if (expected.length < 16 || provided.length === 0) {
    return false;
  }
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
