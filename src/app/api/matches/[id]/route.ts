import { NextResponse } from "next/server";
import { toPublicItem, toPublicVerificationQuestions } from "@/domain/schemas";
import { handleApiError } from "@/lib/api-helpers";
import { authorizeItemAccess } from "@/lib/auth-token";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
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

    const [lostItem, foundItem, session, recovery] = await Promise.all([
      repo.getItemById(match.lostItemId),
      repo.getItemById(match.foundItemId),
      repo.getVerificationByMatchId(match.id),
      repo.getRecoveryByMatchId(match.id),
    ]);

    const isVerified = session?.status === "verified";
    const canSeePickupCode =
      auth.payload.itemId === match.lostItemId || recovery?.status === "closed";
    return NextResponse.json({
      match,
      lostItem: lostItem ? toPublicItem(lostItem) : null,
      foundItem: foundItem ? toPublicItem(foundItem) : null,
      contacts: isVerified
        ? {
            lostContact: lostItem?.contactInfo ?? null,
            foundContact: foundItem?.contactInfo ?? null,
          }
        : null,
      verification: session
        ? {
            status: session.status,
            attempts: session.attempts,
            maxAttempts: session.maxAttempts,
            lastScore: session.lastScore,
            lastRationale: session.lastRationale,
            questions: toPublicVerificationQuestions(session.questions),
          }
        : null,
      recovery:
        isVerified && recovery
          ? canSeePickupCode
            ? recovery
            : { ...recovery, pickupCode: "****-****" }
          : null,
    });
  } catch (error) {
    return handleApiError(error, 500);
  }
}
