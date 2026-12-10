import { NextResponse } from "next/server";
import { enforceRateLimit, handleApiError } from "@/lib/api-helpers";
import { extractBearerOrHeaderToken, verifyAccessToken } from "@/lib/auth-token";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(request.headers, "notifications:read", 40, 60_000);
  if (rateLimited) {
    return rateLimited;
  }
  try {
    const token = extractBearerOrHeaderToken(request.headers);
    if (!token) {
      return NextResponse.json({ error: "Access token required." }, { status: 401 });
    }
    const payload = verifyAccessToken(token);
    if (!payload) {
      return NextResponse.json({ error: "Invalid or expired access token." }, { status: 401 });
    }

    const { id } = await context.params;
    const repo = getRepository();
    const updated = await repo.markNotificationRead(id, payload.itemId);
    if (!updated) {
      return NextResponse.json(
        { error: "Notification not found or unauthorized." },
        { status: 403 },
      );
    }
    return NextResponse.json({ notification: updated });
  } catch (error) {
    return handleApiError(error, 500, "notifications:read");
  }
}
