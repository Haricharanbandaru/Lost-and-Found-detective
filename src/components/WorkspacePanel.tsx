"use client";

import { useState } from "react";
import type { WorkspaceData } from "@/domain/api-schemas";
import { useCaseWorkspaceActions } from "@/hooks/useCaseWorkspace";
import { MatchItemCard } from "./workspace/MatchItemCard";
import { NotificationsList } from "./workspace/NotificationsList";
import { ProgressTracker } from "./workspace/ProgressTracker";

export type { WorkspaceData };

interface WorkspacePanelProps {
  activeItemId: string;
  accessToken: string;
  workspace: WorkspaceData | null;
  loading: boolean;
  onTokenChange: (itemId: string, token: string) => void;
  onRefreshWorkspace: () => Promise<void>;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}

function CaseLookupForm({
  lookupId,
  lookupToken,
  onLookupIdChange,
  onLookupTokenChange,
  onSubmit,
}: {
  lookupId: string;
  lookupToken: string;
  onLookupIdChange: (val: string) => void;
  onLookupTokenChange: (val: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <details className="advanced-box" style={{ marginBottom: "1rem" }}>
      <summary>Open an existing case with Item ID &amp; token</summary>
      <form onSubmit={onSubmit} style={{ marginTop: "0.7rem" }}>
        <div className="field">
          <label htmlFor="lookup-item-id">Case Item ID</label>
          <input
            id="lookup-item-id"
            type="text"
            value={lookupId}
            onChange={(e) => onLookupIdChange(e.target.value)}
            placeholder="Paste item ID"
          />
        </div>
        <div className="field">
          <label htmlFor="lookup-token">Signed Access Token</label>
          <input
            id="lookup-token"
            type="password"
            value={lookupToken}
            onChange={(e) => onLookupTokenChange(e.target.value)}
            placeholder="Paste access token"
          />
        </div>
        <button type="submit" className="btn btn-secondary btn-sm">
          Load Protected Case
        </button>
      </form>
    </details>
  );
}

function WorkspaceMatchesSection({
  workspace,
  actions,
}: {
  workspace: WorkspaceData;
  actions: ReturnType<typeof useCaseWorkspaceActions>;
}) {
  return (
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
          {workspace.matches.map((entry) => (
            <MatchItemCard
              key={entry.match.id}
              entry={entry}
              itemType={workspace.item.type}
              answers={actions.answers}
              onAnswerChange={(qId, val) => actions.setAnswers((prev) => ({ ...prev, [qId]: val }))}
              handoverPoint={actions.handoverPoint}
              onHandoverPointChange={actions.setHandoverPoint}
              pickupCodeInput={actions.pickupCodeInput}
              onPickupCodeInputChange={actions.setPickupCodeInput}
              onSubmitVerification={actions.submitVerification}
              onManualReview={actions.resolveManualReview}
              onArrangeRecovery={actions.arrangeRecovery}
              onCloseRecovery={actions.closeRecovery}
              isBusy={actions.busyMatchId === entry.match.id}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ActiveWorkspaceContent({
  workspace,
  actions,
}: {
  workspace: WorkspaceData;
  actions: ReturnType<typeof useCaseWorkspaceActions>;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div className="subcard">
        <div className="row-wrap" style={{ justifyContent: "space-between" }}>
          <strong>{workspace.item.title}</strong>
          <span className="badge badge-verified">{workspace.item.status.replace("_", " ")}</span>
        </div>
        <p className="hint" style={{ marginTop: "0.35rem" }}>
          Case ID: <code>{workspace.item.id}</code> · Analysis:{" "}
          {workspace.item.analysisSource ?? "pending"} · Your contact:{" "}
          {workspace.ownerPrivateInfo.contactInfo}
        </p>
        <ProgressTracker status={workspace.item.status} />
      </div>
      <NotificationsList
        notifications={workspace.notifications}
        onMarkRead={actions.markNotificationRead}
      />
      <WorkspaceMatchesSection workspace={workspace} actions={actions} />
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
  );
}

function WorkspaceEmptyOrLoading({ loading }: { loading: boolean }) {
  if (loading) {
    return (
      <div className="subcard" role="status">
        <p style={{ margin: 0, fontWeight: 600 }}>Loading protected case workspace...</p>
      </div>
    );
  }
  return (
    <div className="subcard">
      <p style={{ margin: 0, fontWeight: 600 }}>No active case open yet.</p>
      <p className="hint" style={{ marginTop: "0.3rem" }}>
        Submit a lost or found report on the left—or click <strong>Try demo</strong> above—to track
        progress, view AI match scores, answer private verification questions, and arrange pickup.
      </p>
    </div>
  );
}

export function WorkspacePanel(props: WorkspacePanelProps) {
  const [lookupId, setLookupId] = useState(props.activeItemId);
  const [lookupToken, setLookupToken] = useState(props.accessToken);
  const actions = useCaseWorkspaceActions({
    activeItemId: props.activeItemId,
    accessToken: props.accessToken,
    onRefreshWorkspace: props.onRefreshWorkspace,
    onAnnounce: props.onAnnounce,
  });

  return (
    <section aria-labelledby="workspace-heading" className="card">
      <div
        className="row-wrap"
        style={{ justifyContent: "space-between", marginBottom: "0.25rem" }}
      >
        <h2 id="workspace-heading" tabIndex={-1} style={{ margin: 0 }}>
          Case Workspace
        </h2>
        {props.workspace && props.activeItemId && props.accessToken ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={actions.copyCredentials}
          >
            Copy case ID and token
          </button>
        ) : null}
      </div>
      <p className="hint" style={{ marginBottom: "0.85rem" }}>
        Protected by your signed HMAC-SHA256 secret token. Opens automatically after submitting a
        report.
      </p>
      <CaseLookupForm
        lookupId={lookupId}
        lookupToken={lookupToken}
        onLookupIdChange={setLookupId}
        onLookupTokenChange={setLookupToken}
        onSubmit={(event) => {
          event.preventDefault();
          props.onTokenChange(lookupId.trim(), lookupToken.trim());
        }}
      />
      {props.workspace ? (
        <ActiveWorkspaceContent workspace={props.workspace} actions={actions} />
      ) : (
        <WorkspaceEmptyOrLoading loading={props.loading} />
      )}
    </section>
  );
}
