"use client";

import { useState } from "react";
import { MATCHING_CONFIG } from "@/config/matching";
import {
  ApiErrorResponseSchema,
  RecoverArrangeResponseSchema,
  VerifyResponseSchema,
} from "@/domain/api-schemas";

type AnnounceFn = (message: string, tone?: "info" | "success" | "error") => void;

async function postJsonAction(
  url: string,
  accessToken: string,
  payload: Record<string, unknown>,
  fallbackError: string,
): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-access-token": accessToken },
    body: JSON.stringify(payload),
  });
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const parsed = ApiErrorResponseSchema.safeParse(json);
    throw new Error(parsed.success && parsed.data.error ? parsed.data.error : fallbackError);
  }
  return json;
}

async function copyCaseCredentials(
  activeItemId: string,
  accessToken: string,
  onAnnounce: AnnounceFn,
) {
  if (!activeItemId || !accessToken) {
    return;
  }
  try {
    await navigator.clipboard.writeText(
      `Case Item ID: ${activeItemId}\nSigned Access Token: ${accessToken}`,
    );
    onAnnounce("Case ID and signed access token copied to clipboard.", "success");
  } catch {
    onAnnounce("Could not access clipboard. Copy your Item ID shown below.", "error");
  }
}

async function markNotificationAsRead(
  notificationId: string,
  accessToken: string,
  onRefreshWorkspace: () => Promise<void>,
  onAnnounce: AnnounceFn,
) {
  try {
    const res = await fetch(`/api/notifications/${notificationId}/read`, {
      method: "POST",
      headers: { "x-access-token": accessToken },
    });
    if (res.ok) {
      await onRefreshWorkspace();
    }
  } catch {
    onAnnounce("Could not update notification.", "error");
  }
}

async function sendVerifyAction(
  matchId: string,
  questions: Array<{ id: string; prompt: string }>,
  answers: Record<string, string>,
  accessToken: string,
  onAnnounce: AnnounceFn,
) {
  const body = {
    answers: questions.map((q) => ({ questionId: q.id, answer: answers[q.id] ?? "" })),
  };
  const json = await postJsonAction(
    `/api/matches/${matchId}/verify`,
    accessToken,
    body,
    "Verification failed.",
  );
  const data = VerifyResponseSchema.parse(json);
  onAnnounce(
    `Verification result: ${data.outcome}. ${data.verification.lastRationale ?? ""}`,
    data.outcome === "verified" ? "success" : "info",
  );
}

async function sendArrangeAction(
  matchId: string,
  handoverPoint: string,
  accessToken: string,
  onAnnounce: AnnounceFn,
) {
  const json = await postJsonAction(
    `/api/matches/${matchId}/recover`,
    accessToken,
    { action: "arrange", handoverPoint },
    "Could not arrange recovery.",
  );
  const data = RecoverArrangeResponseSchema.parse(json);
  onAnnounce(`Recovery arranged. One-time pickup code: ${data.recovery.pickupCode}`, "success");
}

async function sendReviewAction(
  matchId: string,
  decision: "verified" | "rejected",
  accessToken: string,
  onAnnounce: AnnounceFn,
) {
  await postJsonAction(
    `/api/matches/${matchId}/review`,
    accessToken,
    { decision },
    "Manual review action failed.",
  );
  onAnnounce(`Manual review marked as ${decision}.`, "success");
}

async function sendCloseRecoveryAction(
  matchId: string,
  pickupCode: string,
  accessToken: string,
  onAnnounce: AnnounceFn,
  clearInput: () => void,
) {
  await postJsonAction(
    `/api/matches/${matchId}/recover`,
    accessToken,
    { action: "close", pickupCode },
    "Could not close recovery.",
  );
  onAnnounce("Pickup code confirmed and case closed!", "success");
  clearInput();
}

function useBusyRunner(onRefreshWorkspace: () => Promise<void>, onAnnounce: AnnounceFn) {
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);

  async function runBusy(matchId: string, fn: () => Promise<void>, fallbackErr: string) {
    setBusyMatchId(matchId);
    try {
      await fn();
      await onRefreshWorkspace();
    } catch (error) {
      onAnnounce(error instanceof Error ? error.message : fallbackErr, "error");
    } finally {
      setBusyMatchId(null);
    }
  }

  return { busyMatchId, runBusy };
}

function buildActionCallbacks(ctx: {
  activeItemId: string;
  accessToken: string;
  answers: Record<string, string>;
  handoverPoint: string;
  pickupCodeInput: string;
  setPickupCodeInput: (v: string) => void;
  onRefreshWorkspace: () => Promise<void>;
  onAnnounce: AnnounceFn;
  runBusy: (matchId: string, fn: () => Promise<void>, fallbackErr: string) => Promise<void>;
}) {
  return {
    copyCredentials: () => copyCaseCredentials(ctx.activeItemId, ctx.accessToken, ctx.onAnnounce),
    markNotificationRead: (id: string) =>
      markNotificationAsRead(id, ctx.accessToken, ctx.onRefreshWorkspace, ctx.onAnnounce),
    submitVerification: (matchId: string, q: Array<{ id: string; prompt: string }>) =>
      ctx.runBusy(
        matchId,
        () => sendVerifyAction(matchId, q, ctx.answers, ctx.accessToken, ctx.onAnnounce),
        "Verification error.",
      ),
    resolveManualReview: (matchId: string, decision: "verified" | "rejected") =>
      ctx.runBusy(
        matchId,
        () => sendReviewAction(matchId, decision, ctx.accessToken, ctx.onAnnounce),
        "Manual review error.",
      ),
    arrangeRecovery: (matchId: string) =>
      ctx.runBusy(
        matchId,
        () => sendArrangeAction(matchId, ctx.handoverPoint, ctx.accessToken, ctx.onAnnounce),
        "Recovery error.",
      ),
    closeRecovery: (matchId: string) =>
      ctx.runBusy(
        matchId,
        () =>
          sendCloseRecoveryAction(
            matchId,
            ctx.pickupCodeInput,
            ctx.accessToken,
            ctx.onAnnounce,
            () => ctx.setPickupCodeInput(""),
          ),
        "Closure error.",
      ),
  };
}

export function useCaseWorkspaceActions(params: {
  activeItemId: string;
  accessToken: string;
  onRefreshWorkspace: () => Promise<void>;
  onAnnounce: AnnounceFn;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [handoverPoint, setHandoverPoint] = useState<string>(
    MATCHING_CONFIG.defaults.handoverPoint,
  );
  const [pickupCodeInput, setPickupCodeInput] = useState("");
  const { busyMatchId, runBusy } = useBusyRunner(params.onRefreshWorkspace, params.onAnnounce);

  return {
    answers,
    setAnswers,
    handoverPoint,
    setHandoverPoint,
    pickupCodeInput,
    setPickupCodeInput,
    busyMatchId,
    ...buildActionCallbacks({
      ...params,
      answers,
      handoverPoint,
      pickupCodeInput,
      setPickupCodeInput,
      runBusy,
    }),
  };
}
