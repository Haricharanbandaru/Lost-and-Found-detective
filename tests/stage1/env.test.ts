import { describe, expect, it } from "vitest";
import { getServerEnv, isFirestoreConfigured, isGeminiConfigured } from "@/lib/env";

describe("getServerEnv", () => {
  it("provides safe defaults for models and storage backend", () => {
    const env = getServerEnv({});
    expect(env.GEMINI_MODEL).toBe("gemini-3.8-flash");
    expect(env.GEMINI_EMBEDDING_MODEL).toBe("gemini-embedding-2");
    expect(env.STORAGE_BACKEND).toBe("memory");
    expect(isGeminiConfigured(env)).toBe(false);
    expect(isFirestoreConfigured(env)).toBe(false);
  });

  it("detects when Gemini and Firestore are configured", () => {
    const env = getServerEnv({
      GEMINI_API_KEY: "test-key",
      STORAGE_BACKEND: "firestore",
      FIREBASE_PROJECT_ID: "demo-project",
      FIREBASE_CLIENT_EMAIL: "svc@demo-project.iam.gserviceaccount.com",
      FIREBASE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    });
    expect(isGeminiConfigured(env)).toBe(true);
    expect(isFirestoreConfigured(env)).toBe(true);
  });

  it("rejects invalid storage backends", () => {
    expect(() => getServerEnv({ STORAGE_BACKEND: "sqlite" })).toThrow();
  });
});
