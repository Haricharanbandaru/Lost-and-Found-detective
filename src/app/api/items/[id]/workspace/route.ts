import { NextResponse } from "next/server";
import { toPublicItem, toPublicVerificationQuestions } from "@/domain/schemas";
import { handleApiError } from "@/lib/api-helpers";
import { authorizeItemAccess } from "@/lib/auth-token";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = authorizeItemAccess(request.headers, [id]);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const repo = getRepository();
    const item = await repo.getItemById(id);
    if (!item) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 });
    }

    const [matches, notifications] = await Promise.all([
      repo.listMatchesForItem(id),
      repo.listNotificationsForItem(id),
    ]);

    const enrichedMatches = await Promise.all(
      matches.map(async (match) => {
        const counterpartyId = match.lostItemId === id ? match.foundItemId : match.lostItemId;
        const [counterparty, session, recovery] = await Promise.all([
          repo.getItemById(counterpartyId),
          repo.getVerificationByMatchId(match.id),
          repo.getRecoveryByMatchId(match.id),
        ]);

        const isVerified = session?.status === "verified";
        const canSeePickupCode = id === match.lostItemId || recovery?.status === "closed";
        return {
          match,
          counterpartyItem: counterparty ? toPublicItem(counterparty) : null,
          counterpartyContact: isVerified && counterparty ? counterparty.contactInfo : null,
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
        };
      }),
    );

    return NextResponse.json({
      item: toPublicItem(item),
      ownerPrivateInfo: {
        contactInfo: item.contactInfo,
        privateNote: item.privateNote,
        extractedPrivateDetails: item.attributes?.privateDetails ?? [],
      },
      notifications,
      matches: enrichedMatches,
    });
  } catch (error) {
    return handleApiError(error, 500);
  }
}
