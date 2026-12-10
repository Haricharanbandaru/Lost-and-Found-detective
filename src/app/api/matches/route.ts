import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { getRepository } from "@/storage";

export async function GET() {
  try {
    const repo = getRepository();
    const matches = await repo.listMatches();
    return NextResponse.json({ matches });
  } catch (error) {
    return handleApiError(error, 500);
  }
}
