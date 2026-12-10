import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { checkRateLimit, getClientRateLimitKey } from "./rate-limit";
import { toSafeErrorMessage } from "./sanitize";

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
      {
        status: 429,
        headers: { "Retry-After": String(result.retryAfterSeconds) },
      },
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

export function handleApiError(error: unknown, fallbackStatus = 400): NextResponse {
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
  const message = toSafeErrorMessage(error, "Unable to process request.");
  return NextResponse.json({ error: message }, { status: fallbackStatus });
}
