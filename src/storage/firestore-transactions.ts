import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { z } from "zod";
import {
  ItemRecordSchema,
  MatchRecordSchema,
  RecoveryRecordSchema,
  VerificationSessionSchema,
  type ItemRecord,
  type MatchRecord,
  type RecoveryRecord,
  type VerificationSession,
} from "@/domain/schemas";
import { ApiHttpError } from "@/lib/api-errors";
import { parseFirestoreDoc } from "./firestore-client";
import type { RecoveryTransactionContext, VerificationTransactionContext } from "./repository";

async function readTxDoc<T>(
  tx: Transaction,
  db: Firestore,
  col: string,
  id: string,
  schema: z.ZodType<T>,
): Promise<T | null> {
  const snap = await tx.get(db.collection(col).doc(id));
  return snap.exists ? parseFirestoreDoc(schema, snap.data(), `${col}/${id}`) : null;
}

export async function runReserveVerificationAttempt(
  db: Firestore,
  matchId: string,
): Promise<{ match: MatchRecord; session: VerificationSession }> {
  return db.runTransaction(async (tx) => {
    const [match, session] = await Promise.all([
      readTxDoc(tx, db, "matches", matchId, MatchRecordSchema),
      readTxDoc(tx, db, "verifications", matchId, VerificationSessionSchema),
    ]);
    if (!match) {
      throw new ApiHttpError(404, "Match record not found.");
    }
    if (!session) {
      throw new ApiHttpError(404, "Verification session not found.");
    }
    if (session.status !== "pending") {
      throw new ApiHttpError(409, `Verification session is already finalized (${session.status}).`);
    }
    if (session.attempts >= session.maxAttempts) {
      throw new ApiHttpError(409, "Maximum verification attempts reached.");
    }
    const updatedSession: VerificationSession = {
      ...session,
      attempts: session.attempts + 1,
      updatedAt: new Date().toISOString(),
    };
    tx.set(db.collection("verifications").doc(matchId), updatedSession);
    return { match, session: updatedSession };
  });
}

export async function runFinalizeVerificationAttempt(
  db: Firestore,
  matchId: string,
  updater: (ctx: VerificationTransactionContext) => {
    session: VerificationSession;
    match?: MatchRecord;
    items?: ItemRecord[];
  },
): Promise<{ match: MatchRecord; session: VerificationSession }> {
  return db.runTransaction(async (tx) => {
    const [match, session] = await Promise.all([
      readTxDoc(tx, db, "matches", matchId, MatchRecordSchema),
      readTxDoc(tx, db, "verifications", matchId, VerificationSessionSchema),
    ]);
    if (!match || !session) {
      throw new ApiHttpError(404, "Match or verification session not found.");
    }
    if (session.status !== "pending") {
      throw new ApiHttpError(409, "Verification session is already finalized.");
    }
    const [lostItem, foundItem] = await Promise.all([
      readTxDoc(tx, db, "items", match.lostItemId, ItemRecordSchema),
      readTxDoc(tx, db, "items", match.foundItemId, ItemRecordSchema),
    ]);
    const updates = updater({ match, session, lostItem, foundItem });
    tx.set(db.collection("verifications").doc(matchId), updates.session);
    if (updates.match) {
      tx.set(db.collection("matches").doc(matchId), updates.match);
    }
    for (const item of updates.items ?? []) {
      tx.set(db.collection("items").doc(item.id), item);
    }
    return { match: updates.match ?? match, session: updates.session };
  });
}

export async function runCloseRecoveryTransaction(
  db: Firestore,
  matchId: string,
  updater: (ctx: RecoveryTransactionContext) => {
    match: MatchRecord;
    recovery: RecoveryRecord;
    items: ItemRecord[];
  },
): Promise<{ match: MatchRecord; recovery: RecoveryRecord }> {
  return db.runTransaction(async (tx) => {
    const [match, recovery] = await Promise.all([
      readTxDoc(tx, db, "matches", matchId, MatchRecordSchema),
      readTxDoc(tx, db, "recoveries", matchId, RecoveryRecordSchema),
    ]);
    if (!match) {
      throw new ApiHttpError(404, "Match record not found.");
    }
    if (!recovery || recovery.status !== "arranged") {
      const msg =
        recovery?.status === "closed"
          ? "Recovery pickup code has already been used."
          : "No active recovery arrangement found for this match.";
      throw new ApiHttpError(409, msg);
    }
    const [lostItem, foundItem] = await Promise.all([
      readTxDoc(tx, db, "items", match.lostItemId, ItemRecordSchema),
      readTxDoc(tx, db, "items", match.foundItemId, ItemRecordSchema),
    ]);
    const updates = updater({ match, recovery, lostItem, foundItem });
    tx.set(db.collection("matches").doc(matchId), updates.match);
    tx.set(db.collection("recoveries").doc(matchId), updates.recovery);
    for (const item of updates.items) {
      tx.set(db.collection("items").doc(item.id), item);
    }
    return { match: updates.match, recovery: updates.recovery };
  });
}
