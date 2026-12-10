import { applicationDefault, cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { getServerEnv, resolveFirebaseProjectId } from "@/lib/env";
import { logSafeWarn } from "@/lib/logger";

let cachedDb: Firestore | null = null;

export function getFirestoreClient(): Firestore {
  if (cachedDb) {
    return cachedDb;
  }
  const env = getServerEnv();
  const projectId = resolveFirebaseProjectId(env);
  const hasExplicitKey =
    env.FIREBASE_CLIENT_EMAIL.length > 0 && env.FIREBASE_PRIVATE_KEY.length > 0;
  const credential = hasExplicitKey
    ? cert({
        projectId,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      })
    : applicationDefault();

  const existingApp = getApps().find((app) => app.name === "lost-found-detective");
  const app: App =
    existingApp ??
    initializeApp(
      {
        credential,
        projectId,
      },
      "lost-found-detective",
    );

  const db = getFirestore(app, env.FIRESTORE_DATABASE_ID);
  db.settings({ ignoreUndefinedProperties: true });
  cachedDb = db;
  return db;
}

export function parseFirestoreDoc<T>(
  schema: z.ZodType<T>,
  raw: unknown,
  context: string,
): T | null {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    logSafeWarn("firestore", `Invalid document skipped in ${context}.`);
    return null;
  }
  return parsed.data;
}
