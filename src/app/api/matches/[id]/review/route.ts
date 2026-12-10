import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveManualReview } from "@/agent/detective-agent";
import { enforceRateLimit, handleApiError, readJsonBody } from "@/lib/api-helpers";
import { authorizeItemAccess, authorizeReviewerSecret } from "@/lib/auth-token";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

const ManualReviewDecisionSchema = z.object({
  decision: z.enum(["verified", "rejected"]),
});

export async function POST(request: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(request.headers, "matches:review", 15, 60_000);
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

    // Only a staff reviewer (x-reviewer-secret) or the found-item holder may resolve manual review.
    const isReviewer = authorizeReviewerSecret(request.headers);
    if (!isReviewer) {
      const auth = authorizeItemAccess(request.headers, [match.foundItemId]);
      if (!auth.ok) {
        return NextResponse.json(
          {
            error:
              auth.status === 403
                ? "Only the found-item holder or an authorized reviewer may decide manual review."
                : auth.error,
          },
          { status: auth.status },
        );
      }
    }

    const body = await readJsonBody(request);
    const parsed = ManualReviewDecisionSchema.parse(body);
    const updatedMatch = await resolveManualReview(id, parsed.decision, repo);
    return NextResponse.json({ match: updatedMatch });
  } catch (error) {
    return handleApiError(error, 400);
  }
}
