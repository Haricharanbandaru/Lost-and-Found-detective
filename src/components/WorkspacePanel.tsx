"use client";

import { useState } from "react";
import type {
  MatchRecord,
  NotificationRecord,
  PublicItemView,
  RecoveryRecord,
} from "@/domain/schemas";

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
  onTokenChange: (itemId: string, token: string) => void;
  onRefreshWorkspace: () => Promise<void>;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}

export function WorkspacePanel({
  activeItemId,
  accessToken,
  workspace,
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
      <h2 id="workspace-heading" style={{ marginTop: 0 }}>
        Private Case Workspace
      </h2>
      <p className="hint" style={{ marginBottom: "0.75rem" }}>
        Protected by a signed HMAC-SHA256 secret token issued per report.
      </p>

      <form onSubmit={handleLoadCase} className="subcard" style={{ marginBottom: "1rem" }}>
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
        <button type="submit" className="btn btn-secondary">
          Load Protected Case
        </button>
      </form>

      {!workspace ? (
        <p className="hint">
          Submit a report on the left (or paste an existing Item ID and signed token above) to
          inspect matches, answer verification questions, view notifications, and coordinate
          recovery.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div className="subcard">
            <div className="row-wrap" style={{ justifyContent: "space-between" }}>
              <strong>{workspace.item.title}</strong>
              <span className="badge verified">{workspace.item.status.replace("_", " ")}</span>
            </div>
            <p className="hint" style={{ marginTop: "0.4rem" }}>
              Item ID: <code>{workspace.item.id}</code> | Analysis:{" "}
              {workspace.item.analysisSource ?? "pending"}
            </p>
            <p className="hint">Your contact: {workspace.ownerPrivateInfo.contactInfo}</p>
            {activeItemId && accessToken ? (
              <p className="hint" style={{ wordBreak: "break-all" }}>
                Active token saved in session (<code>{accessToken.slice(0, 18)}...</code>)
              </p>
            ) : null}
          </div>

          <div>
            <h3 style={{ margin: "0 0 0.5rem" }}>In-App Notifications</h3>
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
                          className="btn btn-secondary"
                          onClick={() => handleMarkRead(note.id)}
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p style={{ margin: "0.35rem 0 0" }}>{note.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 style={{ margin: "0 0 0.5rem" }}>Matches &amp; Ownership Verification</h3>
            {workspace.matches.length === 0 ? (
              <p className="hint">No candidate matches exceeded the threshold yet.</p>
            ) : (
              <ul className="item-list">
                {workspace.matches.map((entry) => {
                  const { match, counterpartyItem, counterpartyContact, verification, recovery } =
                    entry;
                  const isBusy = busyMatchId === match.id;
                  return (
                    <li key={match.id} className="subcard">
                      <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                        <strong>
                          Match {Math.round(match.score * 100)}% —{" "}
                          {counterpartyItem?.title ?? "Matched Item"}
                        </strong>
                        <span className="badge">{match.status.replace("_", " ")}</span>
                      </div>

                      <p className="hint" style={{ margin: "0.35rem 0" }}>
                        Score breakdown: Attr {Math.round(match.breakdown.attributeScore * 100)}% ·
                        Semantic {Math.round(match.breakdown.semanticScore * 100)}% · Time{" "}
                        {Math.round(match.breakdown.timeScore * 100)}% · Location{" "}
                        {Math.round(match.breakdown.locationScore * 100)}%
                      </p>
                      <p className="hint">Why matched: {match.breakdown.reasons.join("; ")}</p>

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
                          <p className="badge warning">Escalated to Manual Review</p>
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

                      {counterpartyContact ? (
                        <div style={{ marginTop: "0.75rem" }}>
                          <p className="badge verified">
                            Verified — Contact Unlocked: {counterpartyContact}
                          </p>
                        </div>
                      ) : (
                        <p className="hint" style={{ marginTop: "0.4rem" }}>
                          Counterparty contact details stay hidden until verified.
                        </p>
                      )}

                      {verification?.status === "verified" && !recovery ? (
                        <div style={{ marginTop: "0.75rem" }}>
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
                      ) : null}

                      {recovery ? (
                        <div style={{ marginTop: "0.75rem" }}>
                          <p style={{ margin: "0 0 0.35rem" }}>
                            <strong>Handover Point:</strong> {recovery.handoverPoint}
                          </p>
                          <p style={{ margin: "0 0 0.5rem" }}>
                            <strong>One-Time Pickup Code:</strong>{" "}
                            <code>{recovery.pickupCode}</code> ({recovery.status})
                          </p>
                          {recovery.status === "arranged" && workspace.item.type === "lost" ? (
                            <p className="hint">
                              Present this one-time pickup code to the found-item holder or handover
                              desk to confirm recovery.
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
                              <button type="submit" className="btn btn-primary" disabled={isBusy}>
                                Confirm Handover &amp; Close
                              </button>
                            </form>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <h3 style={{ margin: "0 0 0.5rem" }}>Agent Audit Log</h3>
            <ol style={{ margin: 0, paddingLeft: "1.2rem" }}>
              {workspace.item.auditLog.map((entry) => (
                <li key={entry.id} style={{ marginBottom: "0.35rem" }}>
                  <strong>{entry.action}</strong> ({entry.actor}):{" "}
                  {entry.fromStatus ? `${entry.fromStatus} -> ` : ""}
                  {entry.toStatus} — {entry.detail}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
