import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { MATCHING_CONFIG } from "@/config/matching";
import {
  toPublicVerificationQuestions,
  type MatchRecord,
  type RecoveryRecord,
  type VerificationSession,
} from "@/domain/schemas";
import type { LostFoundRepository } from "@/storage/repository";
import { ApiHttpError } from "./api-errors";
import { authorizeItemAccess, authorizeReviewerSecret } from "./auth-token";
import { logSafeError } from "./logger";
import { checkRateLimit, getClientRateLimitKey } from "./rate-limit";

export function enforceRateLimit(
  headers: Headers,
  scope: string,
  limit = 30,
  windowMs = 60_000,
): NextResponse | null {
  const key = getClientRateLimitKey(headers, scope);
  const result = checkRateLimit(key, { limit, windowMs });
  if (!result.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } },
    );
  }
  return null;
}

export async function readJsonBody(
  request: Request,
  maxBytes: number = MATCHING_CONFIG.limits.maxJsonBodyBytes,
): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new ApiHttpError(413, "Request body exceeds maximum allowed size.");
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw new ApiHttpError(400, "Unable to read request body.");
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new ApiHttpError(413, "Request body exceeds maximum allowed size.");
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new ApiHttpError(400, "Invalid JSON request body.");
  }
}

export function handleApiError(error: unknown, fallbackStatus = 500, scope = "api"): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }
  if (error instanceof ApiHttpError) {
    return NextResponse.json({ error: error.publicMessage }, { status: error.status });
  }
  logSafeError(scope, error);
  const safeMessage =
    fallbackStatus >= 500 ? "Internal server error." : "Unable to process request.";
  return NextResponse.json({ error: safeMessage }, { status: fallbackStatus });
}

export async function loadMatchOrError(
  matchId: string,
  repo: LostFoundRepository,
): Promise<{ ok: true; match: MatchRecord } | { ok: false; response: NextResponse }> {
  const match = await repo.getMatchById(matchId);
  if (!match) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Match not found." }, { status: 404 }),
    };
  }
  return { ok: true, match };
}

export function requireItemOrReviewerAuth(
  headers: Headers,
  allowedItemIds: string[],
  forbiddenMessage: string,
):
  { ok: true; isReviewer: boolean; itemId: string | null } | { ok: false; response: NextResponse } {
  if (authorizeReviewerSecret(headers)) {
    return { ok: true, isReviewer: true, itemId: null };
  }
  const auth = authorizeItemAccess(headers, allowedItemIds);
  if (!auth.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: auth.status === 403 ? forbiddenMessage : auth.error },
        { status: auth.status },
      ),
    };
  }
  return { ok: true, isReviewer: false, itemId: auth.payload.itemId };
}

export function formatPublicVerificationView(session: VerificationSession | null) {
  if (!session) {
    return null;
  }
  return {
    status: session.status,
    attempts: session.attempts,
    maxAttempts: session.maxAttempts,
    lastScore: session.lastScore,
    lastRationale: session.lastRationale,
    questions: toPublicVerificationQuestions(session.questions),
  };
}

export function formatPublicRecoveryView(
  recovery: RecoveryRecord | null,
  session: VerificationSession | null,
  viewerItemId: string,
  lostItemId: string,
): RecoveryRecord | null {
  if (session?.status !== "verified" || !recovery) {
    return null;
  }
  const canSeePickupCode = viewerItemId === lostItemId || recovery.status === "closed";
  return canSeePickupCode ? recovery : { ...recovery, pickupCode: "****-****" };
}
