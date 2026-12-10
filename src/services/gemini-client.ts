import { GoogleGenAI } from "@google/genai";
import { MATCHING_CONFIG } from "@/config/matching";
import { getServerEnv, isGeminiConfigured } from "@/lib/env";

export const GEMINI_TIMEOUT_MS = MATCHING_CONFIG.ai.timeoutMs;
export const GEMINI_INTERACTION_REQUEST_OPTIONS = {
  timeout: GEMINI_TIMEOUT_MS,
  maxRetries: 0,
} as const;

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
    cachedClient = new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      httpOptions: { timeout: GEMINI_TIMEOUT_MS },
    });
  }
  return cachedClient;
}

export function setGeminiClientForTests(client: GeminiClientLike | null | undefined): void {
  testOverrideClient = client;
}

export async function withGeminiTimeout<T>(
  promise: Promise<T>,
  ms = GEMINI_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini request timed out after ${ms}ms.`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
