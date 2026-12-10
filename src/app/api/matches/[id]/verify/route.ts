import { NextResponse } from "next/server";
import { submitVerificationAndAdvance } from "@/agent/detective-agent";
import { SubmitVerificationAnswersSchema } from "@/domain/schemas";
import { enforceRateLimit, handleApiError, readJsonBody } from "@/lib/api-helpers";
import { authorizeItemAccess } from "@/lib/auth-token";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(request.headers, "matches:verify", 15, 60_000);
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

    const session = await repo.getVerificationByMatchId(id);
    if (!session) {
      return NextResponse.json({ error: "Verification session not found." }, { status: 404 });
    }

    // Only the counterparty claimant (not the author of session.targetItemId) may answer verification.
    const claimantItemId =
      session.targetItemId === match.foundItemId ? match.lostItemId : match.foundItemId;
    const auth = authorizeItemAccess(request.headers, [claimantItemId]);
    if (!auth.ok) {
      return NextResponse.json(
        {
          error:
            auth.status === 403
              ? "Only the claimant for this match may submit verification answers."
              : auth.error,
        },
        { status: auth.status },
      );
    }

    const body = await readJsonBody(request);
    const parsed = SubmitVerificationAnswersSchema.parse(body);
    const result = await submitVerificationAndAdvance(id, parsed.answers, repo);

    return NextResponse.json({
      outcome: result.outcome,
      match: result.match,
      verification: {
        status: result.session.status,
        attempts: result.session.attempts,
        maxAttempts: result.session.maxAttempts,
        lastScore: result.session.lastScore,
        lastRationale: result.session.lastRationale,
      },
      contactUnlocked: result.outcome === "verified",
    });
  } catch (error) {
    return handleApiError(error, 400);
  }
}
