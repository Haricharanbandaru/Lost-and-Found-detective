"use client";

import { useCallback, useEffect, useState } from "react";
import type { ItemType, PublicItemView } from "@/domain/schemas";
import { DemoWalkthrough } from "./DemoWalkthrough";
import { ItemsFeed } from "./ItemsFeed";
import { ReportForm, type ReportCreatedPayload } from "./ReportForm";
import { WorkspacePanel, type WorkspaceData } from "./WorkspacePanel";

const STORAGE_KEY_ID = "lfd_active_item_id";
const STORAGE_KEY_TOKEN = "lfd_active_access_token";

const FLOW_STEPS = [
  { num: "1", title: "Report", desc: "Upload a photo, description, time & campus spot." },
  {
    num: "2",
    title: "AI match",
    desc: "Gemini extracts traits and scores embeddings, time & distance.",
  },
  {
    num: "3",
    title: "Verify",
    desc: "Private questions prove ownership before contacts unlock.",
  },
  {
    num: "4",
    title: "Recover",
    desc: "Meet at a safe handover desk with a one-time pickup code.",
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
          <span className="brand-mark">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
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
              Public Board
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content" className="container">
        <section aria-labelledby="hero-heading" className="hero">
          <h1 id="hero-heading">Find what matters, verify privately, recover safely.</h1>
          <p className="hero-subtitle">
            AI-powered lost and found matching using photos, descriptions, timestamps, and campus
            locations.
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
        </section>

        <section aria-label="How it works" className="flow-grid">
          {FLOW_STEPS.map((step) => (
            <div key={step.num} className="flow-card">
              <span className="flow-icon" aria-hidden="true">
                {step.num}
              </span>
              <div>
                <strong style={{ display: "block" }}>{step.title}</strong>
                <p className="hint">{step.desc}</p>
              </div>
            </div>
          ))}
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
