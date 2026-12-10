import { z } from "zod";

const serverEnvSchema = z.object({
  GEMINI_API_KEY: z.string().trim().optional().default(""),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.8-flash"),
  GEMINI_EMBEDDING_MODEL: z.string().trim().min(1).default("gemini-embedding-2"),
  AUTH_SECRET: z.string().trim().optional().default(""),
  REVIEWER_SECRET: z.string().trim().optional().default(""),
  STORAGE_BACKEND: z.enum(["memory", "firestore"]).default("memory"),
  FIREBASE_PROJECT_ID: z.string().trim().optional().default(""),
  FIREBASE_CLIENT_EMAIL: z.string().trim().optional().default(""),
  FIREBASE_PRIVATE_KEY: z.string().trim().optional().default(""),
  FIRESTORE_DATABASE_ID: z.string().trim().min(1).default("(default)"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

const ENV_KEYS = [
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "GEMINI_EMBEDDING_MODEL",
  "AUTH_SECRET",
  "REVIEWER_SECRET",
  "STORAGE_BACKEND",
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
  "FIRESTORE_DATABASE_ID",
] as const;

export function getServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("Server environment configuration must not be accessed in the browser.");
  }

  const normalized: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    normalized[key] = source[key] || undefined;
  }
  return serverEnvSchema.parse(normalized);
}

export function isGeminiConfigured(env: ServerEnv = getServerEnv()): boolean {
  return env.GEMINI_API_KEY.length > 0;
}

export const DEFAULT_FIREBASE_PROJECT_ID = "lost-found-detective-879e7";

export function isFirestoreConfigured(env: ServerEnv = getServerEnv()): boolean {
  return env.STORAGE_BACKEND === "firestore";
}

export function resolveFirebaseProjectId(env: ServerEnv = getServerEnv()): string {
  return env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;
}
