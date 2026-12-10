import { beforeEach, describe, expect, it, vi } from "vitest";

describe("Stage 8: Firestore Client ADC & Explicit Credential Initialization", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it("initializes Firebase Admin with Application Default Credentials and default project when private key is omitted", async () => {
    const applicationDefault = vi.fn(() => ({ kind: "adc-cred" }));
    const cert = vi.fn(() => ({ kind: "cert-cred" }));
    const getApps = vi.fn(() => []);
    const initializeApp = vi.fn(() => ({ name: "lost-found-detective" }));
    const settings = vi.fn();
    const getFirestore = vi.fn(() => ({ settings }));

    vi.doMock("firebase-admin/app", () => ({
      applicationDefault,
      cert,
      getApps,
      initializeApp,
    }));
    vi.doMock("firebase-admin/firestore", () => ({
      getFirestore,
    }));

    vi.stubEnv("STORAGE_BACKEND", "firestore");
    vi.stubEnv("FIREBASE_PROJECT_ID", "");
    vi.stubEnv("FIREBASE_CLIENT_EMAIL", "");
    vi.stubEnv("FIREBASE_PRIVATE_KEY", "");

    const { getFirestoreClient } = await import("@/storage/firestore-client");
    getFirestoreClient();

    expect(applicationDefault).toHaveBeenCalledTimes(1);
    expect(cert).not.toHaveBeenCalled();
    expect(initializeApp).toHaveBeenCalledWith(
      {
        credential: { kind: "adc-cred" },
        projectId: "lost-found-detective-879e7",
      },
      "lost-found-detective",
    );
    expect(settings).toHaveBeenCalledWith({ ignoreUndefinedProperties: true });
  });

  it("uses cert() credentials when FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY are provided", async () => {
    const applicationDefault = vi.fn(() => ({ kind: "adc-cred" }));
    const cert = vi.fn(() => ({ kind: "cert-cred" }));
    const getApps = vi.fn(() => []);
    const initializeApp = vi.fn(() => ({ name: "lost-found-detective" }));
    const settings = vi.fn();
    const getFirestore = vi.fn(() => ({ settings }));

    vi.doMock("firebase-admin/app", () => ({
      applicationDefault,
      cert,
      getApps,
      initializeApp,
    }));
    vi.doMock("firebase-admin/firestore", () => ({
      getFirestore,
    }));

    vi.stubEnv("STORAGE_BACKEND", "firestore");
    vi.stubEnv("FIREBASE_PROJECT_ID", "custom-proj");
    vi.stubEnv("FIREBASE_CLIENT_EMAIL", "svc@custom-proj.iam.gserviceaccount.com");
    vi.stubEnv("FIREBASE_PRIVATE_KEY", "line1\\nline2");

    const { getFirestoreClient } = await import("@/storage/firestore-client");
    getFirestoreClient();

    expect(cert).toHaveBeenCalledWith({
      projectId: "custom-proj",
      clientEmail: "svc@custom-proj.iam.gserviceaccount.com",
      privateKey: "line1\nline2",
    });
    expect(applicationDefault).not.toHaveBeenCalled();
  });
});
