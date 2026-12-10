import { NextResponse } from "next/server";
import { z } from "zod";
import { arrangeMatchRecovery, closeMatchRecovery } from "@/agent/detective-agent";
import {
  enforceRateLimit,
  handleApiError,
  loadMatchOrError,
  readJsonBody,
  requireItemOrReviewerAuth,
} from "@/lib/api-helpers";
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
    const matchLookup = await loadMatchOrError(id, repo);
    if (!matchLookup.ok) {
      return matchLookup.response;
    }

    const { match } = matchLookup;
    const body = await readJsonBody(request);
    const parsed = RecoverActionSchema.parse(body);

    if (parsed.action === "arrange") {
      const auth = requireItemOrReviewerAuth(
        request.headers,
        [match.lostItemId, match.foundItemId],
        "You are not authorized to arrange recovery for this match.",
      );
      if (!auth.ok) {
        return auth.response;
      }
      const result = await arrangeMatchRecovery(id, { handoverPoint: parsed.handoverPoint }, repo);
      const canSeePickupCode = auth.isReviewer || auth.itemId === match.lostItemId;
      return NextResponse.json({
        match: result.match,
        recovery: canSeePickupCode
          ? result.recovery
          : { ...result.recovery, pickupCode: "****-****" },
      });
    }

    const closeAuth = requireItemOrReviewerAuth(
      request.headers,
      [match.foundItemId],
      "Only the found-item holder or handover staff may confirm the pickup code and close recovery.",
    );
    if (!closeAuth.ok) {
      return closeAuth.response;
    }

    const result = await closeMatchRecovery(id, parsed.pickupCode, repo);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, 500, "matches:recover");
  }
}
