import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  toPublicVerificationQuestions,
  type MatchRecord,
  type RecoveryRecord,
  type VerificationSession,
} from "@/domain/schemas";
import { authorizeItemAccess, authorizeReviewerSecret } from "./auth-token";
import { logSafeError } from "./logger";
import { checkRateLimit, getClientRateLimitKey } from "./rate-limit";
import { toSafeErrorMessage } from "./sanitize";
import type { LostFoundRepository } from "@/storage/repository";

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

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    throw new Error("Invalid JSON request body.");
  }
}

export function handleApiError(error: unknown, fallbackStatus = 400, scope = "api"): NextResponse {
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
  logSafeError(scope, error);
  const message = toSafeErrorMessage(error, "Unable to process request.");
  return NextResponse.json({ error: message }, { status: fallbackStatus });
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
