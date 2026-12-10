import { NextResponse } from "next/server";
import { z } from "zod";
import { arrangeMatchRecovery, closeMatchRecovery } from "@/agent/detective-agent";
import { enforceRateLimit, handleApiError, readJsonBody } from "@/lib/api-helpers";
import { authorizeItemAccess, authorizeReviewerSecret } from "@/lib/auth-token";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

const RecoverActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("arrange"),
    handoverPoint: z.string().trim().min(3).max(160).optional(),
  }),
  z.object({
    action: z.literal("close"),
    pickupCode: z
      .string()
      .trim()
      .regex(/^[A-Z0-9-]{4,16}$/i),
  }),
]);

export async function POST(request: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(request.headers, "matches:recover", 20, 60_000);
  if (rateLimited) {
    return rateLimited;
  }

  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found." }, { status: 404 });
    }

    const body = await readJsonBody(request);
    const parsed = RecoverActionSchema.parse(body);
    const isReviewer = authorizeReviewerSecret(request.headers);

    if (parsed.action === "arrange") {
      let callerItemId: string | null = null;
      if (!isReviewer) {
        const auth = authorizeItemAccess(request.headers, [match.lostItemId, match.foundItemId]);
        if (!auth.ok) {
          return NextResponse.json({ error: auth.error }, { status: auth.status });
        }
        callerItemId = auth.payload.itemId;
      }

      const result = await arrangeMatchRecovery(id, { handoverPoint: parsed.handoverPoint }, repo);
      const canSeePickupCode = isReviewer || callerItemId === match.lostItemId;
      return NextResponse.json({
        match: result.match,
        recovery: canSeePickupCode
          ? result.recovery
          : { ...result.recovery, pickupCode: "****-****" },
      });
    }

    // Only the found-item holder or authorized handover staff may confirm the one-time pickup code and close.
    if (!isReviewer) {
      const auth = authorizeItemAccess(request.headers, [match.foundItemId]);
      if (!auth.ok) {
        return NextResponse.json(
          {
            error:
              auth.status === 403
                ? "Only the found-item holder or handover staff may confirm the pickup code and close recovery."
                : auth.error,
          },
          { status: auth.status },
        );
      }
    }

    const result = await closeMatchRecovery(id, parsed.pickupCode, repo);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, 400);
  }
}
