"use client";

import { useRef, useState } from "react";

interface DemoWalkthroughProps {
  open: boolean;
  onClose: () => void;
}

const DEMO_STEPS = [
  {
    step: "1. Report",
    title: "Synthetic Lost Item Submitted",
    badge: "reported -> analysed",
    summary:
      "A student reports a lost matte black backpack near JRD Tata Memorial Library, IISc Bengaluru (13.0219, 77.5671) with a private note stored server-side only.",
    details: [
      "Category: bag · Colour: black · Brand: Fjallraven · Marks: yellow enamel pin",
      "Gemini Multimodal + Structured Output validates attributes with Zod.",
      "Signed HMAC-SHA256 access token issued exclusively for this demo report.",
    ],
  },
  {
    step: "2. AI Match",
    title: "Autonomous Match Found (92%)",
    badge: "matched",
    summary:
      "Pre-filtered opposite reports within 50 km and 30 days, then scored with Gemini embeddings (gemini-embedding-2), attributes, time, and Haversine distance.",
    details: [
      "Attributes: 95% · Semantic (gemini-embedding-2): 91% · Time: 98% · Location: 99% (0.12 km apart)",
      "Why matched: Same category (bag), matching colour (black), matching brand (Fjallraven), reported 0.12 km and 0.5 hours apart.",
      "Other party contact details remain completely hidden at this stage.",
    ],
  },
  {
    step: "3. Verify",
    title: "Private Ownership Verification",
    badge: "verifying -> verified",
    summary:
      "The agent asks questions derived from the found item's private details without ever sending expected answers to the browser.",
    details: [
      'Question 1: "What electronic device was inside the main compartment?" -> Sample answer: "Silver TI-84 calculator"',
      'Question 2: "Describe any notebook found inside." -> Sample answer: "Green notebook labeled CS101"',
      "Server grades answers (score 0.94 >= 0.70), transitions to verified -> notified, and unlocks handover contact.",
    ],
  },
  {
    step: "4. Recover",
    title: "Handover & One-Time Pickup Code",
    badge: "recovery arranged -> closed",
    summary:
      "Claimant schedules pickup at Main Gate Security & Lost Property Desk, IISc Bengaluru and receives a one-time code.",
    details: [
      "Demo Pickup Code (shown only to claimant): LFD-7A2F-9C41",
      "Found-item holder sees masked code (****-****) until the claimant reads it in person.",
      "Found-item holder submits the code to close the case and append the final audit entry.",
    ],
  },
] as const;

function DemoStepControls({
  stepIndex,
  totalSteps,
  onPrev,
  onNext,
  onFinish,
}: {
  stepIndex: number;
  totalSteps: number;
  onPrev: () => void;
  onNext: () => void;
  onFinish: () => void;
}) {
  return (
    <div className="row-wrap" style={{ justifyContent: "space-between", marginTop: "0.9rem" }}>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={stepIndex === 0}
        onClick={onPrev}
      >
        Previous step
      </button>
      <span className="hint">
        Step {stepIndex + 1} of {totalSteps}
      </span>
      {stepIndex < totalSteps - 1 ? (
        <button type="button" className="btn btn-primary" onClick={onNext}>
          Next step
        </button>
      ) : (
        <button type="button" className="btn btn-primary" onClick={onFinish}>
          Finish demo
        </button>
      )}
    </div>
  );
}

function DemoHeader({ onClose }: { onClose: () => void }) {
  return (
    <div className="row-wrap" style={{ justifyContent: "space-between", marginBottom: "0.75rem" }}>
      <div>
        <span className="badge badge-info">Interactive Demo (Synthetic Data Only)</span>
        <h2 id="demo-walkthrough-heading" style={{ margin: "0.35rem 0 0" }}>
          Guided Judge Walkthrough
        </h2>
      </div>
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Close demo
      </button>
    </div>
  );
}

function resolveTabKeyIndex(currentIdx: number, key: string, total: number): number | null {
  if (key === "ArrowRight") return (currentIdx + 1) % total;
  if (key === "ArrowLeft") return (currentIdx - 1 + total) % total;
  if (key === "Home") return 0;
  if (key === "End") return total - 1;
  return null;
}

function DemoTabPanel({ stepIndex }: { stepIndex: number }) {
  const current = DEMO_STEPS[stepIndex]!;
  return (
    <div
      id={`demo-tabpanel-${stepIndex}`}
      className="subcard"
      role="tabpanel"
      aria-labelledby={`demo-tab-${stepIndex}`}
      tabIndex={0}
      style={{ marginTop: "0.9rem" }}
    >
      <div className="row-wrap" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>{current.title}</h3>
        <span className="badge badge-verified">{current.badge}</span>
      </div>
      <p style={{ margin: "0.5rem 0 0.75rem" }}>{current.summary}</p>
      <ul className="clean-bullets">
        {current.details.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function DemoTabsAndBody({
  stepIndex,
  onSelectStep,
}: {
  stepIndex: number;
  onSelectStep: (idx: number) => void;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(idx: number, event: React.KeyboardEvent<HTMLButtonElement>) {
    const nextIdx = resolveTabKeyIndex(idx, event.key, DEMO_STEPS.length);
    if (nextIdx === null) {
      return;
    }
    event.preventDefault();
    onSelectStep(nextIdx);
    tabRefs.current[nextIdx]?.focus();
  }

  return (
    <>
      <div className="stepper" role="tablist" aria-label="Demo workflow steps">
        {DEMO_STEPS.map((item, idx) => (
          <button
            key={item.step}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            id={`demo-tab-${idx}`}
            type="button"
            role="tab"
            tabIndex={idx === stepIndex ? 0 : -1}
            aria-selected={idx === stepIndex}
            aria-controls={`demo-tabpanel-${idx}`}
            className={`stepper-btn ${idx === stepIndex ? "active" : ""}`}
            onClick={() => onSelectStep(idx)}
            onKeyDown={(e) => handleTabKeyDown(idx, e)}
          >
            {item.step}
          </button>
        ))}
      </div>
      <DemoTabPanel stepIndex={stepIndex} />
    </>
  );
}

export function DemoWalkthrough({ open, onClose }: DemoWalkthroughProps) {
  const [stepIndex, setStepIndex] = useState(0);
  if (!open) {
    return null;
  }

  return (
    <section
      aria-labelledby="demo-walkthrough-heading"
      className="card demo-panel"
      style={{ marginBottom: "1.5rem" }}
    >
      <DemoHeader onClose={onClose} />
      <p className="hint" style={{ marginBottom: "0.9rem" }}>
        Uses self-contained sample data only. No real user records, private notes, or contacts are
        accessed or exposed.
      </p>
      <DemoTabsAndBody stepIndex={stepIndex} onSelectStep={setStepIndex} />
      <DemoStepControls
        stepIndex={stepIndex}
        totalSteps={DEMO_STEPS.length}
        onPrev={() => setStepIndex((prev) => Math.max(0, prev - 1))}
        onNext={() => setStepIndex((prev) => Math.min(DEMO_STEPS.length - 1, prev + 1))}
        onFinish={() => {
          setStepIndex(0);
          onClose();
        }}
      />
    </section>
  );
}
