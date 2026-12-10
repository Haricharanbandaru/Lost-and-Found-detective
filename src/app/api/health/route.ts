import { NextResponse } from "next/server";
import { getServerEnv, isFirestoreConfigured, isGeminiConfigured } from "@/lib/env";

export async function GET() {
  const env = getServerEnv();
  return NextResponse.json({
    status: "ok",
    geminiModel: env.GEMINI_MODEL,
    embeddingModel: env.GEMINI_EMBEDDING_MODEL,
    geminiEnabled: isGeminiConfigured(env),
    storageBackend: isFirestoreConfigured(env) ? "firestore" : "memory",
  });
}
