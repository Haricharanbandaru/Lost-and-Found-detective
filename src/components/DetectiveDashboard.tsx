"use client";

import { useCallback, useEffect, useState } from "react";
import type { ItemType, PublicItemView } from "@/domain/schemas";
import { DemoWalkthrough } from "./DemoWalkthrough";
import { DetectiveHeroIllustration } from "./DetectiveHeroIllustration";
import { ItemsFeed } from "./ItemsFeed";
import { ReportForm, type ReportCreatedPayload } from "./ReportForm";
import { WorkspacePanel, type WorkspaceData } from "./WorkspacePanel";

const STORAGE_KEY_ID = "lfd_active_item_id";
const STORAGE_KEY_TOKEN = "lfd_active_access_token";

function TimelineStepIcon({ step }: { step: "report" | "match" | "verify" | "recover" }) {
  if (step === "report") {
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
        <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
        <rect x="9" y="3" width="6" height="4" rx="1" />
        <path d="M9 12h6M9 16h4" />
      </svg>
    );
  }
  if (step === "match") {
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
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4.35-4.35" />
      </svg>
    );
  }
  if (step === "verify") {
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
        <path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    );
  }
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
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8m0 0h-3m3 0v3" />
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

interface DetectiveDashboardProps {
  initialItems: PublicItemView[];
}

export function DetectiveDashboard({ initialItems }: DetectiveDashboardProps) {
  const [items, setItems] = useState<PublicItemView[]>(initialItems);
  const [filter, setFilter] = useState<"all" | ItemType>("all");
  const [reportType, setReportType] = useState<ItemType>("lost");
  const [demoOpen, setDemoOpen] = useState(false);
  const [activeItemId, setActiveItemId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [announcement, setAnnouncement] = useState<{
    message: string;
    tone: "info" | "success" | "error";
  } | null>(null);

  const announce = useCallback((message: string, tone: "info" | "success" | "error" = "info") => {
    setAnnouncement({ message, tone });
  }, []);

  const fetchItems = useCallback(async () => {
    const res = await fetch("/api/items");
    if (res.ok) {
      const data = (await res.json()) as { items: PublicItemView[] };
      setItems(data.items);
    }
  }, []);

  const fetchWorkspace = useCallback(
    async (itemId: string, token: string) => {
      if (!itemId || !token) {
        setWorkspace(null);
        return;
      }
      setWorkspaceLoading(true);
      try {
        const res = await fetch(`/api/items/${encodeURIComponent(itemId)}/workspace`, {
          headers: { "x-access-token": token },
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          announce(err.error ?? "Unable to load protected case.", "error");
          setWorkspace(null);
          return;
        }
        const data = (await res.json()) as WorkspaceData;
        setWorkspace(data);
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [announce],
  );

  useEffect(() => {
    const savedId = window.sessionStorage.getItem(STORAGE_KEY_ID) ?? "";
    const savedToken = window.sessionStorage.getItem(STORAGE_KEY_TOKEN) ?? "";
    if (!savedId || !savedToken) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/items/${encodeURIComponent(savedId)}/workspace`, {
        headers: { "x-access-token": savedToken },
      });
      if (cancelled || !res.ok) {
        return;
      }
      const data = (await res.json()) as WorkspaceData;
      if (!cancelled) {
        setActiveItemId(savedId);
        setAccessToken(savedToken);
        setWorkspace(data);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTokenChange = useCallback(
    (itemId: string, token: string) => {
      setActiveItemId(itemId);
      setAccessToken(token);
      if (itemId && token) {
        window.sessionStorage.setItem(STORAGE_KEY_ID, itemId);
        window.sessionStorage.setItem(STORAGE_KEY_TOKEN, token);
        void fetchWorkspace(itemId, token);
      } else {
        window.sessionStorage.removeItem(STORAGE_KEY_ID);
        window.sessionStorage.removeItem(STORAGE_KEY_TOKEN);
        setWorkspace(null);
      }
    },
    [fetchWorkspace],
  );

  const handleReportCreated = useCallback(
    async (payload: ReportCreatedPayload) => {
      handleTokenChange(payload.item.id, payload.accessToken);
      await fetchItems();
      document.getElementById("workspace-heading")?.scrollIntoView({ behavior: "smooth" });
    },
    [fetchItems, handleTokenChange],
  );

  const handleRefreshWorkspace = useCallback(async () => {
    await Promise.all([fetchWorkspace(activeItemId, accessToken), fetchItems()]);
  }, [accessToken, activeItemId, fetchItems, fetchWorkspace]);

  function startReportFlow(type: ItemType) {
    setReportType(type);
    document.getElementById("report-heading")?.scrollIntoView({ behavior: "smooth" });
    const titleEl = document.getElementById("report-title");
    if (titleEl instanceof HTMLInputElement) {
      titleEl.focus({ preventScroll: true });
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <span className="brand-mark font-display">
            <span className="brand-badge" aria-hidden="true">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
            </span>
            Lost &amp; Found Detective
          </span>
          <nav aria-label="Quick sections" className="row-wrap">
            <a href="#report-heading" className="btn btn-secondary btn-sm">
              Report
            </a>
            <a href="#workspace-heading" className="btn btn-secondary btn-sm">
              Case Workspace
            </a>
            <a href="#public-feed-heading" className="btn btn-secondary btn-sm">
              Case Files
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content" className="container">
        <section aria-labelledby="hero-heading" className="hero">
          <div>
            <span className="hero-eyebrow">Campus Case-File AI Investigator</span>
            <h1 id="hero-heading">Every lost item leaves a clue. Let the detective connect it.</h1>
            <p className="hero-subtitle">
              AI-powered lost and found matching using photos, descriptions, timestamps, and
              locations with private ownership verification.
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-hero-lost"
                onClick={() => startReportFlow("lost")}
              >
                I lost something
              </button>
              <button
                type="button"
                className="btn btn-hero-found"
                onClick={() => startReportFlow("found")}
              >
                I found something
              </button>
              <button
                type="button"
                className="btn btn-hero-demo"
                aria-expanded={demoOpen}
                onClick={() => setDemoOpen((prev) => !prev)}
              >
                Try demo
              </button>
            </div>
          </div>

          <div className="hero-illustration-wrap">
            <DetectiveHeroIllustration />
          </div>
        </section>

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

        <DemoWalkthrough open={demoOpen} onClose={() => setDemoOpen(false)} />

        <div aria-live="polite" aria-atomic="true">
          {announcement ? (
            <div className={`status-banner ${announcement.tone}`} role="status">
              {announcement.message}
            </div>
          ) : null}
        </div>

        <div className="grid-layout">
          <ReportForm
            selectedType={reportType}
            onTypeChange={setReportType}
            onCreated={handleReportCreated}
            onAnnounce={announce}
          />
          <WorkspacePanel
            key={`${activeItemId}:${accessToken}`}
            activeItemId={activeItemId}
            accessToken={accessToken}
            workspace={workspace}
            loading={workspaceLoading}
            onTokenChange={handleTokenChange}
            onRefreshWorkspace={handleRefreshWorkspace}
            onAnnounce={announce}
          />
        </div>

        <ItemsFeed items={items} filter={filter} onFilterChange={setFilter} />
      </main>

      <footer className="container" style={{ paddingTop: 0 }}>
        <p className="hint">
          Lost &amp; Found Detective · Server-side Gemini &amp; Firestore security · Contact details
          remain hidden until ownership is verified.
        </p>
      </footer>
    </>
  );
}
