import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveManualReview } from "@/agent/detective-agent";
import {
  enforceRateLimit,
  handleApiError,
  loadMatchOrError,
  readJsonBody,
  requireItemOrReviewerAuth,
} from "@/lib/api-helpers";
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
    const matchLookup = await loadMatchOrError(id, repo);
    if (!matchLookup.ok) {
      return matchLookup.response;
    }

    const auth = requireItemOrReviewerAuth(
      request.headers,
      [matchLookup.match.foundItemId],
      "Only the found-item holder or an authorized reviewer may decide manual review.",
    );
    if (!auth.ok) {
      return auth.response;
    }

    const body = await readJsonBody(request);
    const parsed = ManualReviewDecisionSchema.parse(body);
    const updatedMatch = await resolveManualReview(id, parsed.decision, repo);
    return NextResponse.json({ match: updatedMatch });
  } catch (error) {
    return handleApiError(error, 400, "matches:review");
  }
}
