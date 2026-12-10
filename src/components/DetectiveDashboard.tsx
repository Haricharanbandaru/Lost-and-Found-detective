"use client";

import { useCallback, useEffect, useState } from "react";
import type { ItemType, PublicItemView } from "@/domain/schemas";
import { ItemsFeed } from "./ItemsFeed";
import { ReportForm, type ReportCreatedPayload } from "./ReportForm";
import { WorkspacePanel, type WorkspaceData } from "./WorkspacePanel";

const STORAGE_KEY_ID = "lfd_active_item_id";
const STORAGE_KEY_TOKEN = "lfd_active_access_token";

interface DetectiveDashboardProps {
  initialItems: PublicItemView[];
}

export function DetectiveDashboard({ initialItems }: DetectiveDashboardProps) {
  const [items, setItems] = useState<PublicItemView[]>(initialItems);
  const [filter, setFilter] = useState<"all" | ItemType>("all");
  const [activeItemId, setActiveItemId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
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
    },
    [fetchItems, handleTokenChange],
  );

  const handleRefreshWorkspace = useCallback(async () => {
    await Promise.all([fetchWorkspace(activeItemId, accessToken), fetchItems()]);
  }, [accessToken, activeItemId, fetchItems, fetchWorkspace]);

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <div>
            <h1 style={{ margin: 0, fontSize: "1.6rem" }}>Lost &amp; Found Detective</h1>
            <p className="hint" style={{ margin: 0 }}>
              Multimodal AI matching, private ownership verification, and secure handover
            </p>
          </div>
          <nav aria-label="Quick sections" className="row-wrap">
            <a href="#report-heading" className="btn btn-secondary">
              Report Item
            </a>
            <a href="#workspace-heading" className="btn btn-secondary">
              Case Workspace
            </a>
            <a href="#public-feed-heading" className="btn btn-secondary">
              Public Board
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content" className="container">
        <div aria-live="polite" aria-atomic="true">
          {announcement ? (
            <div className={`status-banner ${announcement.tone}`} role="status">
              {announcement.message}
            </div>
          ) : null}
        </div>

        <div className="grid-layout">
          <ReportForm onCreated={handleReportCreated} onAnnounce={announce} />
          <WorkspacePanel
            key={`${activeItemId}:${accessToken}`}
            activeItemId={activeItemId}
            accessToken={accessToken}
            workspace={workspace}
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
