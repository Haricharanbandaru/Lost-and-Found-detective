import type { ReactNode } from "react";

const TIMELINE_STEP_ICONS: Record<"report" | "match" | "verify" | "recover", ReactNode> = {
  report: (
    <>
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <rect x="9" y="3" width="6" height="4" rx="1" />
      <path d="M9 12h6M9 16h4" />
    </>
  ),
  match: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
    </>
  ),
  verify: (
    <>
      <path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  recover: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8m0 0h-3m3 0v3" />
    </>
  ),
};

function TimelineStepIcon({ step }: { step: "report" | "match" | "verify" | "recover" }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      {TIMELINE_STEP_ICONS[step]}
    </svg>
  );
}

const TIMELINE_STEPS = [
  {
    key: "report" as const,
    num: "Step 1",
    title: "Report",
    desc: "Log photo, description, timestamp & campus spot.",
  },
  {
    key: "match" as const,
    num: "Step 2",
    title: "AI match",
    desc: "Gemini scores attributes, embeddings, time & distance.",
  },
  {
    key: "verify" as const,
    num: "Step 3",
    title: "Verify",
    desc: "Private questions prove ownership before contacts unlock.",
  },
  {
    key: "recover" as const,
    num: "Step 4",
    title: "Recover",
    desc: "Coordinate handover with a one-time pickup code.",
  },
] as const;

export function WorkflowTimeline() {
  return (
    <section aria-label="How it works">
      <ol className="timeline">
        {TIMELINE_STEPS.map((step) => (
          <li key={step.key} className="timeline-step">
            <span className="timeline-node" aria-hidden="true">
              <TimelineStepIcon step={step.key} />
            </span>
            <div>
              <span className="timeline-step-label">{step.num}</span>
              <strong style={{ display: "block" }}>{step.title}</strong>
              <p className="hint">{step.desc}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
