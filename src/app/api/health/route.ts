import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/api-helpers";
import { getServerEnv, isFirestoreConfigured, isGeminiConfigured } from "@/lib/env";

export async function GET(request: Request) {
  const rateLimited = enforceRateLimit(request.headers, "health:get", 60, 60_000);
  if (rateLimited) {
    return rateLimited;
  }

  const env = getServerEnv();
  return NextResponse.json({
    status: "ok",
    geminiModel: env.GEMINI_MODEL,
    embeddingModel: env.GEMINI_EMBEDDING_MODEL,
    geminiEnabled: isGeminiConfigured(env),
    storageBackend: isFirestoreConfigured(env) ? "firestore" : "memory",
  });
}
