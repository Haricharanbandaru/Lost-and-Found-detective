import { NextResponse } from "next/server";
import { toPublicItem, type MatchRecord } from "@/domain/schemas";
import {
  enforceRateLimit,
  formatPublicRecoveryView,
  formatPublicVerificationView,
  handleApiError,
} from "@/lib/api-helpers";
import { authorizeItemAccess } from "@/lib/auth-token";
import type { LostFoundRepository } from "@/storage/repository";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

async function buildWorkspaceMatchEntry(
  viewerItemId: string,
  match: MatchRecord,
  repo: LostFoundRepository,
) {
  const counterpartyId = match.lostItemId === viewerItemId ? match.foundItemId : match.lostItemId;
  const [counterparty, session, recovery] = await Promise.all([
    repo.getItemById(counterpartyId),
    repo.getVerificationByMatchId(match.id),
    repo.getRecoveryByMatchId(match.id),
  ]);

  const isVerified = session?.status === "verified";
  return {
    match,
    counterpartyItem: counterparty ? toPublicItem(counterparty) : null,
    counterpartyContact: isVerified && counterparty ? counterparty.contactInfo : null,
    verification: formatPublicVerificationView(session),
    recovery: formatPublicRecoveryView(recovery, session, viewerItemId, match.lostItemId),
  };
}

export async function GET(request: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(request.headers, "items:workspace", 60, 60_000);
  if (rateLimited) {
    return rateLimited;
  }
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
      matches.map((match) => buildWorkspaceMatchEntry(id, match, repo)),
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
    return handleApiError(error, 500, "items:workspace");
  }
}
