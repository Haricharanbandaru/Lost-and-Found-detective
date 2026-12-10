"use client";

import type { ItemType, PublicItemView } from "@/domain/schemas";
import { useDetectiveDashboard } from "@/hooks/useDetectiveDashboard";
import { DemoWalkthrough } from "./DemoWalkthrough";
import { HeroSection } from "./HeroSection";
import { ItemsFeed } from "./ItemsFeed";
import { ReportForm } from "./ReportForm";
import { WorkflowTimeline } from "./WorkflowTimeline";
import { WorkspacePanel } from "./WorkspacePanel";

function SiteHeader() {
  return (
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
  );
}

export function DetectiveDashboard({ initialItems }: { initialItems: PublicItemView[] }) {
  const dash = useDetectiveDashboard(initialItems);

  function startReportFlow(type: ItemType) {
    dash.setReportType(type);
    document.getElementById("report-heading")?.scrollIntoView({ behavior: "smooth" });
    const titleEl = document.getElementById("report-title");
    if (titleEl instanceof HTMLInputElement) {
      titleEl.focus({ preventScroll: true });
    }
  }

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="container">
        <HeroSection
          demoOpen={dash.demoOpen}
          onStartReport={startReportFlow}
          onToggleDemo={() => dash.setDemoOpen((prev) => !prev)}
        />
        <WorkflowTimeline />
        <DemoWalkthrough open={dash.demoOpen} onClose={() => dash.setDemoOpen(false)} />
        <div aria-live="polite" aria-atomic="true">
          {dash.announcement ? (
            <div className={`status-banner ${dash.announcement.tone}`} role="status">
              {dash.announcement.message}
            </div>
          ) : null}
        </div>
        <div className="grid-layout">
          <ReportForm
            selectedType={dash.reportType}
            onTypeChange={dash.setReportType}
            onCreated={dash.handleReportCreated}
            onAnnounce={dash.announce}
          />
          <WorkspacePanel
            key={`${dash.activeItemId}:${dash.accessToken}`}
            activeItemId={dash.activeItemId}
            accessToken={dash.accessToken}
            workspace={dash.workspace}
            loading={dash.workspaceLoading}
            onTokenChange={dash.handleTokenChange}
            onRefreshWorkspace={dash.handleRefreshWorkspace}
            onAnnounce={dash.announce}
          />
        </div>
        <ItemsFeed items={dash.items} filter={dash.filter} onFilterChange={dash.setFilter} />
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
