import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveManualReview } from "@/agent/detective-agent";
import { enforceRateLimit, handleApiError, readJsonBody } from "@/lib/api-helpers";
import { authorizeItemAccess } from "@/lib/auth-token";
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

    const auth = authorizeItemAccess(request.headers, [match.lostItemId, match.foundItemId]);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await readJsonBody(request);
    const parsed = ManualReviewDecisionSchema.parse(body);
    const updatedMatch = await resolveManualReview(id, parsed.decision, repo);
    return NextResponse.json({ match: updatedMatch });
  } catch (error) {
    return handleApiError(error, 400);
  }
}
