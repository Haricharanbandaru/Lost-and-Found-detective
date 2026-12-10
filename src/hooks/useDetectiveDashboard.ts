"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiErrorResponseSchema,
  ItemsListResponseSchema,
  WorkspaceDataSchema,
  type WorkspaceData,
} from "@/domain/api-schemas";
import type { ItemType, PublicItemView } from "@/domain/schemas";
import type { ReportCreatedPayload } from "@/hooks/useReportForm";

const STORAGE_KEY_ID = "lfd_active_item_id";
const STORAGE_KEY_TOKEN = "lfd_active_access_token";

async function fetchPublicItemsList(): Promise<PublicItemView[] | null> {
  const res = await fetch("/api/items");
  if (!res.ok) {
    return null;
  }
  const parsed = ItemsListResponseSchema.safeParse(await res.json());
  return parsed.success ? parsed.data.items : null;
}

async function fetchWorkspacePayload(
  itemId: string,
  token: string,
): Promise<{ ok: true; data: WorkspaceData } | { ok: false; error: string }> {
  const res = await fetch(`/api/items/${encodeURIComponent(itemId)}/workspace`, {
    headers: { "x-access-token": token },
  });
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = ApiErrorResponseSchema.safeParse(json);
    return {
      ok: false,
      error: err.success && err.data.error ? err.data.error : "Unable to load protected case.",
    };
  }
  const parsed = WorkspaceDataSchema.safeParse(json);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, error: "Invalid case data." };
}

function useRestoredSessionEffect(
  onRestored: (itemId: string, token: string, data: WorkspaceData) => void,
) {
  useEffect(() => {
    const savedId = window.sessionStorage.getItem(STORAGE_KEY_ID) ?? "";
    const savedToken = window.sessionStorage.getItem(STORAGE_KEY_TOKEN) ?? "";
    if (!savedId || !savedToken) {
      return;
    }
    let cancelled = false;
    void fetchWorkspacePayload(savedId, savedToken).then((result) => {
      if (!cancelled && result.ok) {
        onRestored(savedId, savedToken, result.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [onRestored]);
}

function useWorkspaceSessionState(
  announce: (message: string, tone?: "info" | "success" | "error") => void,
) {
  const [activeItemId, setActiveItemId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  useRestoredSessionEffect(
    useCallback((itemId, token, data) => {
      setActiveItemId(itemId);
      setAccessToken(token);
      setWorkspace(data);
    }, []),
  );

  const fetchWorkspace = useCallback(
    async (itemId: string, token: string) => {
      if (!itemId || !token) {
        setWorkspace(null);
        return;
      }
      setWorkspaceLoading(true);
      try {
        const result = await fetchWorkspacePayload(itemId, token);
        setWorkspace(result.ok ? result.data : null);
        if (!result.ok) {
          announce(result.error, "error");
        }
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [announce],
  );

  const handleTokenChange = useCallback(
    (itemId: string, token: string) => {
      setActiveItemId(itemId);
      setAccessToken(token);
      if (itemId && token) {
        window.sessionStorage.setItem(STORAGE_KEY_ID, itemId);
        window.sessionStorage.setItem(STORAGE_KEY_TOKEN, token);
        void fetchWorkspace(itemId, token);
        return;
      }
      window.sessionStorage.removeItem(STORAGE_KEY_ID);
      window.sessionStorage.removeItem(STORAGE_KEY_TOKEN);
      setWorkspace(null);
    },
    [fetchWorkspace],
  );

  return {
    activeItemId,
    accessToken,
    workspace,
    workspaceLoading,
    fetchWorkspace,
    handleTokenChange,
  };
}

export function useDetectiveDashboard(initialItems: PublicItemView[]) {
  const [items, setItems] = useState<PublicItemView[]>(initialItems);
  const [filter, setFilter] = useState<"all" | ItemType>("all");
  const [reportType, setReportType] = useState<ItemType>("lost");
  const [demoOpen, setDemoOpen] = useState(false);
  const [announcement, setAnnouncement] = useState<{
    message: string;
    tone: "info" | "success" | "error";
  } | null>(null);

  const announce = useCallback((message: string, tone: "info" | "success" | "error" = "info") => {
    setAnnouncement({ message, tone });
  }, []);

  const session = useWorkspaceSessionState(announce);
  const fetchItems = useCallback(async () => {
    const list = await fetchPublicItemsList();
    if (list) {
      setItems(list);
    }
  }, []);

  const { activeItemId, accessToken, fetchWorkspace, handleTokenChange } = session;
  const handleReportCreated = useCallback(
    async (payload: ReportCreatedPayload) => {
      handleTokenChange(payload.item.id, payload.accessToken);
      await fetchItems();
      setTimeout(() => {
        const wsHeading = document.getElementById("workspace-heading");
        if (wsHeading instanceof HTMLElement) {
          wsHeading.scrollIntoView({ behavior: "smooth" });
          wsHeading.focus({ preventScroll: true });
        }
      }, 0);
    },
    [fetchItems, handleTokenChange],
  );

  const handleRefreshWorkspace = useCallback(async () => {
    await Promise.all([fetchWorkspace(activeItemId, accessToken), fetchItems()]);
  }, [accessToken, activeItemId, fetchItems, fetchWorkspace]);

  return {
    items,
    filter,
    setFilter,
    reportType,
    setReportType,
    demoOpen,
    setDemoOpen,
    ...session,
    announcement,
    announce,
    handleReportCreated,
    handleRefreshWorkspace,
  };
}
