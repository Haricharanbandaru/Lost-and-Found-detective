"use client";

import type { ItemType } from "@/domain/schemas";

interface MatchVerificationFormProps {
  matchId: string;
  itemType: ItemType;
  verification: {
    status: "pending" | "verified" | "rejected" | "manual_review";
    attempts: number;
    maxAttempts: number;
    lastRationale: string | null;
    questions: Array<{ id: string; prompt: string }>;
  };
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, value: string) => void;
  onSubmitAnswers: (matchId: string, questions: Array<{ id: string; prompt: string }>) => void;
  onManualReview: (matchId: string, decision: "verified" | "rejected") => void;
  isBusy: boolean;
}

function PendingQuestionsForm(props: {
  matchId: string;
  attempts: number;
  maxAttempts: number;
  questions: Array<{ id: string; prompt: string }>;
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, value: string) => void;
  onSubmitAnswers: (matchId: string, questions: Array<{ id: string; prompt: string }>) => void;
  isBusy: boolean;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmitAnswers(props.matchId, props.questions);
      }}
      style={{ marginTop: "0.75rem" }}
    >
      <p className="hint" style={{ marginBottom: "0.5rem" }}>
        Verification attempts: {props.attempts} / {props.maxAttempts}
      </p>
      {props.questions.map((q) => (
        <div key={q.id} className="field">
          <label htmlFor={`q-${q.id}`}>{q.prompt}</label>
          <input
            id={`q-${q.id}`}
            type="text"
            required
            value={props.answers[q.id] ?? ""}
            onChange={(e) => props.onAnswerChange(q.id, e.target.value)}
          />
        </div>
      ))}
      <button type="submit" className="btn btn-primary" disabled={props.isBusy}>
        {props.isBusy ? "Grading..." : "Submit Verification Answers"}
      </button>
    </form>
  );
}

function ManualReviewControls({
  matchId,
  itemType,
  lastRationale,
  onManualReview,
  isBusy,
}: {
  matchId: string;
  itemType: ItemType;
  lastRationale: string | null;
  onManualReview: (matchId: string, decision: "verified" | "rejected") => void;
  isBusy: boolean;
}) {
  return (
    <div style={{ marginTop: "0.75rem" }}>
      <p className="badge badge-warning">Escalated to Manual Review</p>
      <p className="hint" style={{ margin: "0.35rem 0" }}>
        {lastRationale}
      </p>
      {itemType === "found" ? (
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={isBusy}
            onClick={() => onManualReview(matchId, "verified")}
          >
            Approve Match
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isBusy}
            onClick={() => onManualReview(matchId, "rejected")}
          >
            Reject Match
          </button>
        </div>
      ) : (
        <p className="hint">Awaiting decision from the found-item holder or staff reviewer.</p>
      )}
    </div>
  );
}

export function MatchVerificationForm(props: MatchVerificationFormProps) {
  if (props.verification.status === "pending") {
    return (
      <PendingQuestionsForm
        matchId={props.matchId}
        attempts={props.verification.attempts}
        maxAttempts={props.verification.maxAttempts}
        questions={props.verification.questions}
        answers={props.answers}
        onAnswerChange={props.onAnswerChange}
        onSubmitAnswers={props.onSubmitAnswers}
        isBusy={props.isBusy}
      />
    );
  }
  if (props.verification.status === "manual_review") {
    return (
      <ManualReviewControls
        matchId={props.matchId}
        itemType={props.itemType}
        lastRationale={props.verification.lastRationale}
        onManualReview={props.onManualReview}
        isBusy={props.isBusy}
      />
    );
  }
  return null;
}
