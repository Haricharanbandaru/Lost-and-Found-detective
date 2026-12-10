import { GoogleGenAI } from "@google/genai";
import { getServerEnv, isGeminiConfigured } from "@/lib/env";

export interface GeminiClientLike {
  interactions: {
    create: GoogleGenAI["interactions"]["create"];
  };
  models: {
    embedContent: GoogleGenAI["models"]["embedContent"];
  };
}

let testOverrideClient: GeminiClientLike | null | undefined = undefined;
let cachedClient: GeminiClientLike | null = null;

export function getGeminiClient(): GeminiClientLike | null {
  if (testOverrideClient !== undefined) {
    return testOverrideClient;
  }
  const env = getServerEnv();
  if (!isGeminiConfigured(env)) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return cachedClient;
}

export function setGeminiClientForTests(client: GeminiClientLike | null | undefined): void {
  testOverrideClient = client;
}
