import { NextResponse } from "next/server";
import { toPublicItem, type ItemRecord, type MatchRecord } from "@/domain/schemas";
import {
  enforceRateLimit,
  formatPublicRecoveryView,
  formatPublicVerificationView,
  handleApiError,
  loadMatchOrError,
} from "@/lib/api-helpers";
import { authorizeItemAccess } from "@/lib/auth-token";
import type { LostFoundRepository } from "@/storage/repository";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

function buildContactsIfVerified(
  status: string | undefined,
  lostItem: ItemRecord | null,
  foundItem: ItemRecord | null,
) {
  if (status !== "verified") {
    return null;
  }
  return {
    lostContact: lostItem?.contactInfo ?? null,
    foundContact: foundItem?.contactInfo ?? null,
  };
}

async function loadMatchDetailsResponse(
  match: MatchRecord,
  viewerItemId: string,
  repo: LostFoundRepository,
) {
  const [lostItem, foundItem, session, recovery] = await Promise.all([
    repo.getItemById(match.lostItemId),
    repo.getItemById(match.foundItemId),
    repo.getVerificationByMatchId(match.id),
    repo.getRecoveryByMatchId(match.id),
  ]);

  return NextResponse.json({
    match,
    lostItem: lostItem ? toPublicItem(lostItem) : null,
    foundItem: foundItem ? toPublicItem(foundItem) : null,
    contacts: buildContactsIfVerified(session?.status, lostItem, foundItem),
    verification: formatPublicVerificationView(session),
    recovery: formatPublicRecoveryView(recovery, session, viewerItemId, match.lostItemId),
  });
}

export async function GET(request: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(request.headers, "matches:get", 60, 60_000);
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
    const auth = authorizeItemAccess(request.headers, [match.lostItemId, match.foundItemId]);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    return await loadMatchDetailsResponse(match, auth.payload.itemId, repo);
  } catch (error) {
    return handleApiError(error, 500, "matches:get");
  }
}
