"use client";

import { useState } from "react";
import type {
  MatchRecord,
  NotificationRecord,
  PublicItemView,
  RecoveryRecord,
  WorkflowStatus,
} from "@/domain/schemas";
import { MatchScoreRing } from "./MatchScoreRing";

export interface WorkspaceMatchEntry {
  match: MatchRecord;
  counterpartyItem: PublicItemView | null;
  counterpartyContact: string | null;
  verification: {
    status: "pending" | "verified" | "rejected" | "manual_review";
    attempts: number;
    maxAttempts: number;
    lastScore: number | null;
    lastRationale: string | null;
    questions: Array<{ id: string; prompt: string }>;
  } | null;
  recovery: RecoveryRecord | null;
}

export interface WorkspaceData {
  item: PublicItemView;
  ownerPrivateInfo: {
    contactInfo: string;
    privateNote: string;
    extractedPrivateDetails: string[];
  };
  notifications: NotificationRecord[];
  matches: WorkspaceMatchEntry[];
}

interface WorkspacePanelProps {
  activeItemId: string;
  accessToken: string;
  workspace: WorkspaceData | null;
  loading: boolean;
  onTokenChange: (itemId: string, token: string) => void;
  onRefreshWorkspace: () => Promise<void>;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}

const PROGRESS_STAGES: Array<{ key: WorkflowStatus; label: string }> = [
  { key: "reported", label: "Reported" },
  { key: "analysed", label: "Analysed" },
  { key: "matched", label: "Matched" },
  { key: "verifying", label: "Verifying" },
  { key: "verified", label: "Verified" },
  { key: "notified", label: "Notified" },
  { key: "recovery_arranged", label: "Recovery" },
  { key: "closed", label: "Closed" },
];

function getStepVisualState(
  stepKey: WorkflowStatus,
  currentStatus: WorkflowStatus,
): "done" | "current" | "alert" | "pending" {
  if (currentStatus === "manual_review" || currentStatus === "rejected") {
    const idx = PROGRESS_STAGES.findIndex((s) => s.key === stepKey);
    if (idx <= 3) {
      return "done";
    }
    if (stepKey === "verified") {
      return "alert";
    }
    return "pending";
  }

  const currentIdx = PROGRESS_STAGES.findIndex((s) => s.key === currentStatus);
  const stepIdx = PROGRESS_STAGES.findIndex((s) => s.key === stepKey);
  if (stepIdx < currentIdx) {
    return "done";
  }
  if (stepIdx === currentIdx) {
    return currentStatus === "closed" ? "done" : "current";
  }
  return "pending";
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div>
      <div className="row-wrap" style={{ justifyContent: "space-between", fontSize: "0.8rem" }}>
        <span>{label}</span>
        <strong>{pct}%</strong>
      </div>
      <div className="score-bar-track" aria-hidden="true">
        <div className="score-bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function WorkspacePanel({
  activeItemId,
  accessToken,
  workspace,
  loading,
  onTokenChange,
  onRefreshWorkspace,
  onAnnounce,
}: WorkspacePanelProps) {
  const [lookupId, setLookupId] = useState(activeItemId);
  const [lookupToken, setLookupToken] = useState(accessToken);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [handoverPoint, setHandoverPoint] = useState(
    "Main Gate Security & Lost Property Desk, IISc Bengaluru",
  );
  const [pickupCodeInput, setPickupCodeInput] = useState("");
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);

  async function handleLoadCase(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onTokenChange(lookupId.trim(), lookupToken.trim());
  }

  async function handleCopyCredentials() {
    if (!activeItemId || !accessToken) {
      return;
    }
    const text = `Case Item ID: ${activeItemId}\nSigned Access Token: ${accessToken}`;
    try {
      await navigator.clipboard.writeText(text);
      onAnnounce("Case ID and signed access token copied to clipboard.", "success");
    } catch {
      onAnnounce("Could not access clipboard. Copy your Item ID shown below.", "error");
    }
  }

  async function handleVerifySubmit(
    event: React.FormEvent<HTMLFormElement>,
    matchEntry: WorkspaceMatchEntry,
  ) {
    event.preventDefault();
    if (!matchEntry.verification) {
      return;
    }
    setBusyMatchId(matchEntry.match.id);
    try {
      const payload = {
        answers: matchEntry.verification.questions.map((q) => ({
          questionId: q.id,
          answer: answers[q.id] ?? "",
        })),
      };
      const res = await fetch(`/api/matches/${matchEntry.match.id}/verify`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-access-token": accessToken,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        outcome?: string;
        verification?: { lastRationale?: string | null };
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Verification failed.");
      }
      onAnnounce(
        `Verification result: ${data.outcome}. ${data.verification?.lastRationale ?? ""}`,
        data.outcome === "verified" ? "success" : "info",
      );
      await onRefreshWorkspace();
    } catch (error) {
      onAnnounce(error instanceof Error ? error.message : "Verification error.", "error");
    } finally {
      setBusyMatchId(null);
    }
  }

  async function handleManualReview(matchId: string, decision: "verified" | "rejected") {
    setBusyMatchId(matchId);
    try {
      const res = await fetch(`/api/matches/${matchId}/review`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-access-token": accessToken,
        },
        body: JSON.stringify({ decision }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Manual review action failed.");
      }
      onAnnounce(`Manual review marked as ${decision}.`, "success");
      await onRefreshWorkspace();
    } catch (error) {
      onAnnounce(error instanceof Error ? error.message : "Manual review error.", "error");
    } finally {
      setBusyMatchId(null);
    }
  }

  async function handleArrangeRecovery(matchId: string) {
    setBusyMatchId(matchId);
    try {
      const res = await fetch(`/api/matches/${matchId}/recover`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-access-token": accessToken,
        },
        body: JSON.stringify({ action: "arrange", handoverPoint }),
      });
      const data = (await res.json()) as {
        error?: string;
        recovery?: { pickupCode: string };
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Could not arrange recovery.");
      }
      onAnnounce(
        `Recovery arranged. One-time pickup code: ${data.recovery?.pickupCode ?? ""}`,
        "success",
      );
      await onRefreshWorkspace();
    } catch (error) {
      onAnnounce(error instanceof Error ? error.message : "Recovery error.", "error");
    } finally {
      setBusyMatchId(null);
    }
  }

  async function handleCloseRecovery(event: React.FormEvent<HTMLFormElement>, matchId: string) {
    event.preventDefault();
    setBusyMatchId(matchId);
    try {
      const res = await fetch(`/api/matches/${matchId}/recover`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-access-token": accessToken,
        },
        body: JSON.stringify({ action: "close", pickupCode: pickupCodeInput }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Could not close recovery.");
      }
      onAnnounce("Pickup code confirmed and case closed!", "success");
      setPickupCodeInput("");
      await onRefreshWorkspace();
    } catch (error) {
      onAnnounce(error instanceof Error ? error.message : "Closure error.", "error");
    } finally {
      setBusyMatchId(null);
    }
  }

  async function handleMarkRead(notificationId: string) {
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

  return (
    <section aria-labelledby="workspace-heading" className="card">
      <div
        className="row-wrap"
        style={{ justifyContent: "space-between", marginBottom: "0.25rem" }}
      >
        <h2 id="workspace-heading" style={{ margin: 0 }}>
          Case Workspace
        </h2>
        {workspace && activeItemId && accessToken ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCopyCredentials}
          >
            Copy case ID and token
          </button>
        ) : null}
      </div>
      <p className="hint" style={{ marginBottom: "0.85rem" }}>
        Protected by your signed HMAC-SHA256 secret token. Opens automatically after submitting a
        report.
      </p>

      <details className="advanced-box" style={{ marginBottom: "1rem" }}>
        <summary>Open an existing case with Item ID &amp; token</summary>
        <form onSubmit={handleLoadCase} style={{ marginTop: "0.7rem" }}>
          <div className="field">
            <label htmlFor="lookup-item-id">Case Item ID</label>
            <input
              id="lookup-item-id"
              type="text"
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="Paste item ID"
            />
          </div>
          <div className="field">
            <label htmlFor="lookup-token">Signed Access Token</label>
            <input
              id="lookup-token"
              type="password"
              value={lookupToken}
              onChange={(e) => setLookupToken(e.target.value)}
              placeholder="Paste access token"
            />
          </div>
          <button type="submit" className="btn btn-secondary btn-sm">
            Load Protected Case
          </button>
        </form>
      </details>

      {loading ? (
        <div className="subcard" role="status">
          <p style={{ margin: 0, fontWeight: 600 }}>Loading protected case workspace...</p>
        </div>
      ) : !workspace ? (
        <div className="subcard">
          <p style={{ margin: 0, fontWeight: 600 }}>No active case open yet.</p>
          <p className="hint" style={{ marginTop: "0.3rem" }}>
            Submit a lost or found report on the left—or click <strong>Try demo</strong> above—to
            track progress, view AI match scores, answer private verification questions, and arrange
            pickup.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div className="subcard">
            <div className="row-wrap" style={{ justifyContent: "space-between" }}>
              <strong>{workspace.item.title}</strong>
              <span className="badge badge-verified">
                {workspace.item.status.replace("_", " ")}
              </span>
            </div>
            <p className="hint" style={{ marginTop: "0.35rem" }}>
              Case ID: <code>{workspace.item.id}</code> · Analysis:{" "}
              {workspace.item.analysisSource ?? "pending"} · Your contact:{" "}
              {workspace.ownerPrivateInfo.contactInfo}
            </p>

            <ol className="progress-track" aria-label="Case workflow progress">
              {PROGRESS_STAGES.map((stage) => {
                const state = getStepVisualState(stage.key, workspace.item.status);
                const label =
                  state === "alert"
                    ? workspace.item.status === "manual_review"
                      ? "Manual Review"
                      : "Rejected"
                    : stage.label;
                return (
                  <li key={stage.key} className={`progress-step ${state}`}>
                    {label}
                  </li>
                );
              })}
            </ol>
          </div>

          <div>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1rem" }}>In-App Notifications</h3>
            {workspace.notifications.length === 0 ? (
              <p className="hint">No notifications yet.</p>
            ) : (
              <ul className="item-list">
                {workspace.notifications.map((note) => (
                  <li key={note.id} className="subcard">
                    <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                      <strong>{note.title}</strong>
                      {note.read ? (
                        <span className="badge">Read</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleMarkRead(note.id)}
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p style={{ margin: "0.35rem 0 0", fontSize: "0.9rem" }}>{note.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1rem" }}>
              Matches &amp; Ownership Verification
            </h3>
            {workspace.matches.length === 0 ? (
              <div className="subcard">
                <p style={{ margin: 0, fontWeight: 600 }}>No match above threshold yet.</p>
                <p className="hint" style={{ marginTop: "0.25rem" }}>
                  Your report is analysed and waiting for a matching opposite report within range.
                </p>
              </div>
            ) : (
              <ul className="item-list">
                {workspace.matches.map((entry) => {
                  const { match, counterpartyItem, counterpartyContact, verification, recovery } =
                    entry;
                  const isBusy = busyMatchId === match.id;
                  const isSolved = verification?.status === "verified";
                  return (
                    <li key={match.id} className="subcard">
                      <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                        <strong>{counterpartyItem?.title ?? "Matched Item"}</strong>
                        <span className="badge badge-info">{match.status.replace("_", " ")}</span>
                      </div>

                      <MatchScoreRing score={match.score} reasons={match.breakdown.reasons} />

                      <div className="score-grid">
                        <ScoreBar label="Attributes" value={match.breakdown.attributeScore} />
                        <ScoreBar label="Semantic AI" value={match.breakdown.semanticScore} />
                        <ScoreBar label="Time" value={match.breakdown.timeScore} />
                        <ScoreBar label="Location" value={match.breakdown.locationScore} />
                      </div>

                      {verification && verification.status === "pending" ? (
                        <form
                          onSubmit={(e) => handleVerifySubmit(e, entry)}
                          style={{ marginTop: "0.75rem" }}
                        >
                          <p className="hint" style={{ marginBottom: "0.5rem" }}>
                            Verification attempts: {verification.attempts} /{" "}
                            {verification.maxAttempts}
                          </p>
                          {verification.questions.map((q) => (
                            <div key={q.id} className="field">
                              <label htmlFor={`q-${q.id}`}>{q.prompt}</label>
                              <input
                                id={`q-${q.id}`}
                                type="text"
                                required
                                value={answers[q.id] ?? ""}
                                onChange={(e) =>
                                  setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                              />
                            </div>
                          ))}
                          <button type="submit" className="btn btn-primary" disabled={isBusy}>
                            {isBusy ? "Grading..." : "Submit Verification Answers"}
                          </button>
                        </form>
                      ) : null}

                      {verification && verification.status === "manual_review" ? (
                        <div style={{ marginTop: "0.75rem" }}>
                          <p className="badge badge-warning">Escalated to Manual Review</p>
                          <p className="hint" style={{ margin: "0.35rem 0" }}>
                            {verification.lastRationale}
                          </p>
                          {workspace.item.type === "found" ? (
                            <div className="row-wrap">
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={isBusy}
                                onClick={() => handleManualReview(match.id, "verified")}
                              >
                                Approve Match
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={isBusy}
                                onClick={() => handleManualReview(match.id, "rejected")}
                              >
                                Reject Match
                              </button>
                            </div>
                          ) : (
                            <p className="hint">
                              Awaiting decision from the found-item holder or staff reviewer.
                            </p>
                          )}
                        </div>
                      ) : null}

                      {!isSolved ? (
                        <p className="hint" style={{ marginTop: "0.45rem" }}>
                          Counterparty contact details stay sealed until ownership is verified.
                        </p>
                      ) : (
                        <div className="case-solved-card" aria-label="Case solved summary">
                          <div className="case-solved-header">
                            <svg
                              width="22"
                              height="22"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="9" />
                              <path d="M8.5 12.5l2.5 2.5 4.5-5" />
                            </svg>
                            <h4 style={{ margin: 0, fontSize: "1.05rem" }}>
                              {recovery?.status === "closed"
                                ? "Case solved — Item Recovered"
                                : "Case solved — Ownership Verified"}
                            </h4>
                          </div>

                          {counterpartyContact ? (
                            <p style={{ margin: "0 0 0.55rem", fontSize: "0.92rem" }}>
                              <strong>Unlocked Contact:</strong> {counterpartyContact}
                            </p>
                          ) : null}

                          {!recovery ? (
                            <div style={{ marginTop: "0.5rem" }}>
                              <div className="field">
                                <label htmlFor={`handover-${match.id}`}>Handover Point</label>
                                <input
                                  id={`handover-${match.id}`}
                                  type="text"
                                  value={handoverPoint}
                                  onChange={(e) => setHandoverPoint(e.target.value)}
                                />
                              </div>
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={isBusy}
                                onClick={() => handleArrangeRecovery(match.id)}
                              >
                                Arrange Recovery &amp; Generate Pickup Code
                              </button>
                            </div>
                          ) : (
                            <div>
                              <p style={{ margin: "0 0 0.4rem", fontSize: "0.92rem" }}>
                                <strong>Handover Point:</strong> {recovery.handoverPoint}
                              </p>
                              <div className="row-wrap" style={{ marginBottom: "0.55rem" }}>
                                <strong>One-Time Pickup Code:</strong>
                                <span className="pickup-code-pill">{recovery.pickupCode}</span>
                                <span className="badge badge-verified">{recovery.status}</span>
                              </div>
                              {recovery.status === "arranged" && workspace.item.type === "lost" ? (
                                <p className="hint">
                                  Present this one-time pickup code to the found-item holder or
                                  handover desk to complete recovery.
                                </p>
                              ) : null}
                              {recovery.status === "arranged" && workspace.item.type === "found" ? (
                                <form onSubmit={(e) => handleCloseRecovery(e, match.id)}>
                                  <div className="field">
                                    <label htmlFor={`pickup-${match.id}`}>
                                      Confirm Claimant&apos;s One-Time Pickup Code to Close Case
                                    </label>
                                    <input
                                      id={`pickup-${match.id}`}
                                      type="text"
                                      required
                                      value={pickupCodeInput}
                                      onChange={(e) => setPickupCodeInput(e.target.value)}
                                      placeholder="e.g., LFD-AB12-CD34"
                                    />
                                  </div>
                                  <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={isBusy}
                                  >
                                    Confirm Handover &amp; Close
                                  </button>
                                </form>
                              ) : null}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <details className="advanced-box">
            <summary>Agent Audit Log ({workspace.item.auditLog.length} events)</summary>
            <ol className="clean-bullets" style={{ marginTop: "0.65rem" }}>
              {workspace.item.auditLog.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.action}</strong> ({entry.actor}):{" "}
                  {entry.fromStatus ? `${entry.fromStatus} -> ` : ""}
                  {entry.toStatus} — {entry.detail}
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}
    </section>
  );
}
