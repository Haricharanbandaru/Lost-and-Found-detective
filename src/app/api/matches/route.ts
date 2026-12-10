import { NextResponse } from "next/server";
import { enforceRateLimit, handleApiError } from "@/lib/api-helpers";
import { getRepository } from "@/storage";

export async function GET(request: Request) {
  const rateLimited = enforceRateLimit(request.headers, "matches:list", 60, 60_000);
  if (rateLimited) {
    return rateLimited;
  }
  try {
    const repo = getRepository();
    const matches = await repo.listMatches();
    return NextResponse.json({ matches });
  } catch (error) {
    return handleApiError(error, 500, "matches:list");
  }
}
