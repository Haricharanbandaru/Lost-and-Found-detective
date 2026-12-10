import { NextResponse } from "next/server";
import { toPublicItem } from "@/domain/schemas";
import { handleApiError } from "@/lib/api-helpers";
import { getRepository } from "@/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const repo = getRepository();
    const item = await repo.getItemById(id);
    if (!item) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 });
    }
    const matches = await repo.listMatchesForItem(id);
    return NextResponse.json({
      item: toPublicItem(item),
      matches,
    });
  } catch (error) {
    return handleApiError(error, 500);
  }
}
