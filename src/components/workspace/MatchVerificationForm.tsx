"use client";

import { useState } from "react";
import type { ItemType } from "@/domain/schemas";
import { FieldErrorText } from "../report/FieldErrorText";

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

function VerificationQuestionField(props: {
  question: { id: string; prompt: string };
  value: string;
  hasError: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={`q-${props.question.id}`}>{props.question.prompt}</label>
      <input
        id={`q-${props.question.id}`}
        type="text"
        required
        aria-invalid={props.hasError}
        aria-describedby={props.hasError ? `q-${props.question.id}-error` : undefined}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <FieldErrorText
        id={`q-${props.question.id}-error`}
        message={
          props.hasError ? "Please enter an answer for this verification question." : undefined
        }
      />
    </div>
  );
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
  const [missingIds, setMissingIds] = useState<Record<string, boolean>>({});

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const emptyIds: Record<string, boolean> = {};
    for (const q of props.questions) {
      if (!(props.answers[q.id] ?? "").trim()) {
        emptyIds[q.id] = true;
      }
    }
    if (Object.keys(emptyIds).length > 0) {
      setMissingIds(emptyIds);
      const firstId = props.questions.find((q) => emptyIds[q.id])?.id;
      document.getElementById(`q-${firstId}`)?.focus();
      return;
    }
    setMissingIds({});
    props.onSubmitAnswers(props.matchId, props.questions);
  }

  return (
    <form onSubmit={handleFormSubmit} noValidate style={{ marginTop: "0.75rem" }}>
      <p className="hint" style={{ marginBottom: "0.5rem" }}>
        Verification attempts: {props.attempts} / {props.maxAttempts}
      </p>
      {props.questions.map((q) => (
        <VerificationQuestionField
          key={q.id}
          question={q}
          value={props.answers[q.id] ?? ""}
          hasError={Boolean(missingIds[q.id])}
          onChange={(val) => {
            if (missingIds[q.id] && val.trim()) {
              setMissingIds((prev) => ({ ...prev, [q.id]: false }));
            }
            props.onAnswerChange(q.id, val);
          }}
        />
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
