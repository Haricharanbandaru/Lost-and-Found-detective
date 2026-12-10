import type { WorkflowStatus } from "@/domain/schemas";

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
    return stepKey === "verified" ? "alert" : "pending";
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

export function ProgressTracker({ status }: { status: WorkflowStatus }) {
  return (
    <ol className="progress-track" aria-label="Case workflow progress">
      {PROGRESS_STAGES.map((stage) => {
        const state = getStepVisualState(stage.key, status);
        const label =
          state === "alert"
            ? status === "manual_review"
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
  );
}
