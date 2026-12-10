"use client";

import type { ItemType, RecoveryRecord } from "@/domain/schemas";

interface CaseSolvedCardProps {
  matchId: string;
  itemType: ItemType;
  counterpartyContact: string | null;
  recovery: RecoveryRecord | null;
  handoverPoint: string;
  onHandoverPointChange: (val: string) => void;
  pickupCodeInput: string;
  onPickupCodeInputChange: (val: string) => void;
  onArrangeRecovery: (matchId: string) => void;
  onCloseRecovery: (matchId: string) => void;
  isBusy: boolean;
}

function ArrangeRecoveryForm({
  matchId,
  handoverPoint,
  onHandoverPointChange,
  onArrangeRecovery,
  isBusy,
}: {
  matchId: string;
  handoverPoint: string;
  onHandoverPointChange: (val: string) => void;
  onArrangeRecovery: (matchId: string) => void;
  isBusy: boolean;
}) {
  return (
    <div style={{ marginTop: "0.5rem" }}>
      <div className="field">
        <label htmlFor={`handover-${matchId}`}>Handover Point</label>
        <input
          id={`handover-${matchId}`}
          type="text"
          value={handoverPoint}
          onChange={(e) => onHandoverPointChange(e.target.value)}
        />
      </div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={isBusy}
        onClick={() => onArrangeRecovery(matchId)}
      >
        Arrange Recovery &amp; Generate Pickup Code
      </button>
    </div>
  );
}

function PickupConfirmationForm({
  matchId,
  pickupCodeInput,
  onPickupCodeInputChange,
  onCloseRecovery,
  isBusy,
}: {
  matchId: string;
  pickupCodeInput: string;
  onPickupCodeInputChange: (val: string) => void;
  onCloseRecovery: (matchId: string) => void;
  isBusy: boolean;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onCloseRecovery(matchId);
      }}
    >
      <div className="field">
        <label htmlFor={`pickup-${matchId}`}>
          Confirm Claimant&apos;s One-Time Pickup Code to Close Case
        </label>
        <input
          id={`pickup-${matchId}`}
          type="text"
          required
          value={pickupCodeInput}
          onChange={(e) => onPickupCodeInputChange(e.target.value)}
          placeholder="e.g., LFD-AB12-CD34"
        />
      </div>
      <button type="submit" className="btn btn-primary" disabled={isBusy}>
        Confirm Handover &amp; Close
      </button>
    </form>
  );
}

function RecoveryArrangedDetails(props: {
  matchId: string;
  itemType: ItemType;
  recovery: RecoveryRecord;
  pickupCodeInput: string;
  onPickupCodeInputChange: (val: string) => void;
  onCloseRecovery: (matchId: string) => void;
  isBusy: boolean;
}) {
  const { recovery, itemType } = props;
  return (
    <div>
      <p style={{ margin: "0 0 0.4rem", fontSize: "0.92rem" }}>
        <strong>Handover Point:</strong> {recovery.handoverPoint}
      </p>
      <div className="row-wrap" style={{ marginBottom: "0.55rem" }}>
        <strong>One-Time Pickup Code:</strong>
        <span className="pickup-code-pill">{recovery.pickupCode}</span>
        <span className="badge badge-verified">{recovery.status}</span>
      </div>
      {recovery.status === "arranged" && itemType === "lost" ? (
        <p className="hint">
          Present this one-time pickup code to the found-item holder or handover desk to complete
          recovery.
        </p>
      ) : null}
      {recovery.status === "arranged" && itemType === "found" ? (
        <PickupConfirmationForm
          matchId={props.matchId}
          pickupCodeInput={props.pickupCodeInput}
          onPickupCodeInputChange={props.onPickupCodeInputChange}
          onCloseRecovery={props.onCloseRecovery}
          isBusy={props.isBusy}
        />
      ) : null}
    </div>
  );
}

export function CaseSolvedCard(props: CaseSolvedCardProps) {
  return (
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
          {props.recovery?.status === "closed"
            ? "Case solved — Item Recovered"
            : "Case solved — Ownership Verified"}
        </h4>
      </div>
      {props.counterpartyContact ? (
        <p style={{ margin: "0 0 0.55rem", fontSize: "0.92rem" }}>
          <strong>Unlocked Contact:</strong> {props.counterpartyContact}
        </p>
      ) : null}
      {!props.recovery ? (
        <ArrangeRecoveryForm
          matchId={props.matchId}
          handoverPoint={props.handoverPoint}
          onHandoverPointChange={props.onHandoverPointChange}
          onArrangeRecovery={props.onArrangeRecovery}
          isBusy={props.isBusy}
        />
      ) : (
        <RecoveryArrangedDetails
          matchId={props.matchId}
          itemType={props.itemType}
          recovery={props.recovery}
          pickupCodeInput={props.pickupCodeInput}
          onPickupCodeInputChange={props.onPickupCodeInputChange}
          onCloseRecovery={props.onCloseRecovery}
          isBusy={props.isBusy}
        />
      )}
    </div>
  );
}
