// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DetectiveDashboard } from "@/components/DetectiveDashboard";
import { compressImageFile } from "@/lib/image-compress";
import { createSeedItems } from "@/storage/seed";
import { toPublicItem } from "@/domain/schemas";

const seedPublicItems = createSeedItems().map(toPublicItem);

function buildWorkspaceResponse(
  overrides: {
    itemType?: "lost" | "found";
    verificationStatus?: "pending" | "verified" | "rejected" | "manual_review";
    recoveryStatus?: "arranged" | "closed" | null;
  } = {},
) {
  const itemType = overrides.itemType ?? "lost";
  const verificationStatus = overrides.verificationStatus ?? "pending";
  const recoveryStatus = overrides.recoveryStatus ?? null;
  return {
    item: {
      ...seedPublicItems[0]!,
      id: "case-1",
      type: itemType,
      status:
        recoveryStatus === "closed"
          ? "closed"
          : verificationStatus === "verified"
            ? "notified"
            : "verifying",
      auditLog: [
        {
          id: "aud-1",
          timestamp: "2026-12-10T10:00:00.000Z",
          fromStatus: "reported",
          toStatus: "analysed",
          actor: "gemini-agent",
          action: "analyze_item",
          detail: "Extracted attributes cleanly.",
        },
      ],
    },
    ownerPrivateInfo: {
      contactInfo: "owner@iisc-campus.example.in",
      privateNote: "Silver calculator",
      extractedPrivateDetails: ["Silver TI-84 calculator"],
    },
    notifications: [
      {
        id: "note-1",
        recipientItemId: "case-1",
        matchId: "match-1",
        title: "Match Found",
        message: "Potential match ready.",
        read: false,
        createdAt: "2026-12-10T10:01:00.000Z",
      },
    ],
    matches: [
      {
        match: {
          id: "match-1",
          lostItemId: "case-1",
          foundItemId: "case-found-1",
          score: 0.91,
          breakdown: {
            attributeScore: 0.92,
            semanticScore: 0.88,
            timeScore: 0.95,
            locationScore: 0.96,
            totalScore: 0.91,
            distanceKm: 0.12,
            timeDiffHours: 0.5,
            reasons: ["Matching category (bag)", "Same colour (black)"],
            usedSemanticFallback: true,
          },
          status:
            recoveryStatus === "closed"
              ? "closed"
              : recoveryStatus === "arranged"
                ? "recovery_arranged"
                : "verifying",
          createdAt: "2026-12-10T10:01:00.000Z",
          updatedAt: "2026-12-10T10:01:00.000Z",
        },
        counterpartyItem: seedPublicItems[0]!,
        counterpartyContact:
          verificationStatus === "verified" ? "finder@iisc-campus.example.in" : null,
        verification: {
          status: verificationStatus,
          attempts: verificationStatus === "manual_review" ? 2 : 0,
          maxAttempts: 3,
          lastScore: verificationStatus === "verified" ? 0.95 : null,
          lastRationale: verificationStatus === "manual_review" ? "Partial match" : null,
          questions: [{ id: "q-1", prompt: "What calculator was inside?" }],
        },
        recovery:
          recoveryStatus !== null
            ? {
                id: "rec-1",
                matchId: "match-1",
                handoverPoint: "IISc Security Gate",
                pickupCode: "LFD-AB12-CD34",
                status: recoveryStatus,
                arrangedAt: "2026-12-10T10:05:00.000Z",
                closedAt: recoveryStatus === "closed" ? "2026-12-10T10:10:00.000Z" : null,
              }
            : null,
      },
    ],
  };
}

describe("Stage 8: Frontend Component Interactions, Hooks & Failure Paths", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("supports hero CTA switching, demo walkthrough stepper, feed filtering, geolocation, and error states", async () => {
    const user = userEvent.setup();
    render(<DetectiveDashboard initialItems={seedPublicItems} />);

    // Hero buttons switch report type
    await user.click(screen.getByRole("button", { name: "I found something" }));
    expect((screen.getByLabelText("Report Type") as HTMLSelectElement).value).toBe("found");

    // Demo walkthrough open, step, previous, finish
    await user.click(screen.getByRole("button", { name: "Try demo" }));
    expect(screen.getByRole("heading", { name: "Guided Judge Walkthrough" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByText(/Step 2 of 4/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Previous step" }));
    expect(screen.getByText(/Step 1 of 4/)).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /4\. Recover/ }));
    await user.click(screen.getByRole("button", { name: "Finish demo" }));
    expect(screen.queryByRole("heading", { name: "Guided Judge Walkthrough" })).toBeNull();

    // Items feed filter buttons
    const feedSection = screen.getByRole("region", { name: "Public Case Files" });
    await user.click(screen.getByRole("button", { name: "Lost" }));
    expect(within(feedSection).getAllByRole("listitem").length).toBe(1);
    await user.click(screen.getByRole("button", { name: "All" }));
    expect(within(feedSection).getAllByRole("listitem").length).toBe(3);

    // Preset location updates fields
    await user.click(screen.getByRole("button", { name: "Prakruthi Cafeteria (IISc Bengaluru)" }));
    expect((screen.getByLabelText("Location Name") as HTMLInputElement).value).toBe(
      "Prakruthi Cafeteria (IISc Bengaluru)",
    );

    // Geolocation success & denied failure paths
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (ok: (pos: GeolocationPosition) => void) =>
          ok({ coords: { latitude: 13.025, longitude: 77.568 } } as GeolocationPosition),
      },
    });
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("13.025000");

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (_ok: unknown, fail: (err: { message: string }) => void) =>
          fail({ message: "Permission denied" }),
      },
    });
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Permission denied");
  });

  it("handles report submission, workspace verification, arrange recovery, manual review, pickup closure, and API failure alerts", async () => {
    const user = userEvent.setup();
    let workspaceState = buildWorkspaceResponse({ verificationStatus: "pending" });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/items") {
        return new Response(JSON.stringify({ items: seedPublicItems }), { status: 200 });
      }
      if (url.endsWith("/workspace")) {
        return new Response(JSON.stringify(workspaceState), { status: 200 });
      }
      if (url.endsWith("/read")) {
        return new Response(JSON.stringify({ notification: { id: "note-1", read: true } }), {
          status: 200,
        });
      }
      if (url.endsWith("/verify")) {
        workspaceState = buildWorkspaceResponse({ verificationStatus: "verified" });
        return new Response(
          JSON.stringify({
            outcome: "verified",
            verification: {
              status: "verified",
              attempts: 1,
              maxAttempts: 3,
              lastScore: 0.95,
              lastRationale: "Matched!",
              questions: [],
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/recover")) {
        workspaceState = buildWorkspaceResponse({
          verificationStatus: "verified",
          recoveryStatus: "arranged",
        });
        return new Response(
          JSON.stringify({
            recovery: {
              id: "rec-1",
              matchId: "match-1",
              handoverPoint: "IISc Security Gate",
              pickupCode: "LFD-AB12-CD34",
              status: "arranged",
              arrangedAt: "2026-12-10T10:05:00.000Z",
              closedAt: null,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/review")) {
        return new Response(JSON.stringify({ match: { id: "match-1", status: "notified" } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ error: "Server busy" }), { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);

    // Pre-populate sessionStorage to test session restore on mount
    window.sessionStorage.setItem("lfd_active_item_id", "case-1");
    window.sessionStorage.setItem("lfd_active_access_token", "tok-123");

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(async () => {}) },
    });

    render(<DetectiveDashboard initialItems={seedPublicItems} />);

    // Restored case renders automatically
    expect(await screen.findByText(/Your contact:/)).toBeTruthy();

    // Copy credentials succeeds & fails gracefully
    await user.click(screen.getByRole("button", { name: "Copy case ID and token" }));
    expect(screen.getByRole("status")).toHaveTextContent(/copied to clipboard/i);

    // Mark notification read
    await user.click(screen.getByRole("button", { name: "Mark read" }));

    // Answer verification question & submit
    await user.type(
      screen.getByLabelText("What calculator was inside?"),
      "Silver TI-84 calculator",
    );
    await user.click(screen.getByRole("button", { name: "Submit Verification Answers" }));
    expect(await screen.findByText("Case solved — Ownership Verified")).toBeTruthy();

    // Arrange recovery
    await user.click(screen.getByRole("button", { name: /Arrange Recovery/ }));
    expect(await screen.findByText("LFD-AB12-CD34")).toBeTruthy();

    // Also test found-item close & manual review views via lookup
    workspaceState = buildWorkspaceResponse({
      itemType: "found",
      verificationStatus: "verified",
      recoveryStatus: "arranged",
    });
    await user.click(screen.getByRole("button", { name: "Load Protected Case" }));
    const codeInput = await screen.findByLabelText(/Confirm Claimant's One-Time Pickup Code/);
    await user.type(codeInput, "LFD-AB12-CD34");
    await user.click(screen.getByRole("button", { name: "Confirm Handover & Close" }));

    // Verify manual review found-holder approval UI
    workspaceState = buildWorkspaceResponse({
      itemType: "found",
      verificationStatus: "manual_review",
    });
    await user.click(screen.getByRole("button", { name: "Load Protected Case" }));
    const approveBtn = await screen.findByRole("button", { name: "Approve Match" });
    await user.click(approveBtn);

    // Report form API 500 error announces safe message
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Payload blocked" }), { status: 413 }),
    );
    await user.type(screen.getByLabelText("Item Title"), "Lost Mechanical Pencil");
    await user.type(
      screen.getByLabelText("Public Description"),
      "Lost blue Pentel mechanical pencil at lecture hall.",
    );
    await user.type(
      screen.getByLabelText(/Contact Email or Phone/),
      "student@iisc-campus.example.in",
    );
    fireEvent.submit(screen.getByRole("button", { name: "Submit Report" }).closest("form")!);
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Payload blocked");
    });
  });

  it("compresses uploaded images in browser canvas and handles oversized fallback failure", async () => {
    URL.createObjectURL = vi.fn(() => "blob:mock-image");
    URL.revokeObjectURL = vi.fn();

    class MockImage {
      width = 2048;
      height = 1024;
      onload: (() => void) | null = null;
      set src(_val: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal("Image", MockImage);

    const drawImage = vi.fn();
    let maxMode = false;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() =>
      maxMode
        ? "data:image/jpeg;base64," + "A".repeat(2_200_000)
        : "data:image/jpeg;base64," + "A".repeat(20),
    );

    const okFile = new File([new Uint8Array([1, 2, 3])], "photo.jpg", { type: "image/jpeg" });
    const compressed = await compressImageFile(okFile);
    expect(compressed.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(drawImage).toHaveBeenCalled();

    maxMode = true;
    await expect(compressImageFile(okFile)).rejects.toThrow(/exceeds maximum allowed size/i);
  });
});
