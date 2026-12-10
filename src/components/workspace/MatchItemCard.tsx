"use client";

import type { WorkspaceMatchEntry } from "@/domain/api-schemas";
import type { ItemType, MatchRecord } from "@/domain/schemas";
import { MatchScoreRing } from "../MatchScoreRing";
import { CaseSolvedCard } from "./CaseSolvedCard";
import { MatchVerificationForm } from "./MatchVerificationForm";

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

function MatchBreakdownBars({ breakdown }: { breakdown: MatchRecord["breakdown"] }) {
  return (
    <div className="score-grid">
      <ScoreBar label="Attributes" value={breakdown.attributeScore} />
      <ScoreBar label="Semantic AI" value={breakdown.semanticScore} />
      <ScoreBar label="Time" value={breakdown.timeScore} />
      <ScoreBar label="Location" value={breakdown.locationScore} />
    </div>
  );
}

interface MatchItemCardProps {
  entry: WorkspaceMatchEntry;
  itemType: ItemType;
  answers: Record<string, string>;
  onAnswerChange: (qId: string, value: string) => void;
  handoverPoint: string;
  onHandoverPointChange: (val: string) => void;
  pickupCodeInput: string;
  onPickupCodeInputChange: (val: string) => void;
  onSubmitVerification: (matchId: string, questions: Array<{ id: string; prompt: string }>) => void;
  onManualReview: (matchId: string, decision: "verified" | "rejected") => void;
  onArrangeRecovery: (matchId: string) => void;
  onCloseRecovery: (matchId: string) => void;
  isBusy: boolean;
}

export function MatchItemCard(props: MatchItemCardProps) {
  const { match, counterpartyItem, counterpartyContact, verification, recovery } = props.entry;
  const isSolved = verification?.status === "verified";

  return (
    <li className="subcard">
      <div className="row-wrap" style={{ justifyContent: "space-between" }}>
        <strong>{counterpartyItem?.title ?? "Matched Item"}</strong>
        <span className="badge badge-info">{match.status.replace("_", " ")}</span>
      </div>
      <MatchScoreRing score={match.score} reasons={match.breakdown.reasons} />
      <MatchBreakdownBars breakdown={match.breakdown} />
      {verification ? (
        <MatchVerificationForm
          matchId={match.id}
          itemType={props.itemType}
          verification={verification}
          answers={props.answers}
          onAnswerChange={props.onAnswerChange}
          onSubmitAnswers={props.onSubmitVerification}
          onManualReview={props.onManualReview}
          isBusy={props.isBusy}
        />
      ) : null}
      {!isSolved ? (
        <p className="hint" style={{ marginTop: "0.45rem" }}>
          Counterparty contact details stay sealed until ownership is verified.
        </p>
      ) : (
        <CaseSolvedCard
          matchId={match.id}
          itemType={props.itemType}
          counterpartyContact={counterpartyContact}
          recovery={recovery}
          handoverPoint={props.handoverPoint}
          onHandoverPointChange={props.onHandoverPointChange}
          pickupCodeInput={props.pickupCodeInput}
          onPickupCodeInputChange={props.onPickupCodeInputChange}
          onArrangeRecovery={props.onArrangeRecovery}
          onCloseRecovery={props.onCloseRecovery}
          isBusy={props.isBusy}
        />
      )}
    </li>
  );
}
