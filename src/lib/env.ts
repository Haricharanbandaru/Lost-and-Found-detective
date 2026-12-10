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

export function getServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("Server environment configuration must not be accessed in the browser.");
  }

  return serverEnvSchema.parse({
    GEMINI_API_KEY: source.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: source.GEMINI_MODEL || undefined,
    GEMINI_EMBEDDING_MODEL: source.GEMINI_EMBEDDING_MODEL || undefined,
    AUTH_SECRET: source.AUTH_SECRET || undefined,
    REVIEWER_SECRET: source.REVIEWER_SECRET || undefined,
    STORAGE_BACKEND: source.STORAGE_BACKEND || undefined,
    FIREBASE_PROJECT_ID: source.FIREBASE_PROJECT_ID || undefined,
    FIREBASE_CLIENT_EMAIL: source.FIREBASE_CLIENT_EMAIL || undefined,
    FIREBASE_PRIVATE_KEY: source.FIREBASE_PRIVATE_KEY || undefined,
    FIRESTORE_DATABASE_ID: source.FIRESTORE_DATABASE_ID || undefined,
  });
}

export function isGeminiConfigured(env: ServerEnv = getServerEnv()): boolean {
  return env.GEMINI_API_KEY.length > 0;
}

export function isFirestoreConfigured(env: ServerEnv = getServerEnv()): boolean {
  return (
    env.STORAGE_BACKEND === "firestore" &&
    env.FIREBASE_PROJECT_ID.length > 0 &&
    env.FIREBASE_CLIENT_EMAIL.length > 0 &&
    env.FIREBASE_PRIVATE_KEY.length > 0
  );
}
