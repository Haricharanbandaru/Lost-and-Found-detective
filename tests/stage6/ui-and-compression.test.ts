import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import HomePage from "@/app/page";
import { DemoWalkthrough } from "@/components/DemoWalkthrough";
import { MatchScoreRing } from "@/components/MatchScoreRing";
import { WorkspacePanel, type WorkspaceData } from "@/components/WorkspacePanel";
import { compressImageFile, isSupportedImageMime } from "@/lib/image-compress";
import { resetRepositoryForTests } from "@/storage";

describe("Stage 6: Accessible UI & Image Compression", () => {
  beforeEach(() => {
    resetRepositoryForTests();
  });

  it("validates supported image MIME types and rejects invalid or oversized files before canvas work", async () => {
    expect(isSupportedImageMime("image/jpeg")).toBe(true);
    expect(isSupportedImageMime("image/png")).toBe(true);
    expect(isSupportedImageMime("image/webp")).toBe(true);
    expect(isSupportedImageMime("image/svg+xml")).toBe(false);

    const svgFile = new File(["<svg></svg>"], "bad.svg", { type: "image/svg+xml" });
    await expect(compressImageFile(svgFile)).rejects.toThrow(/JPEG, PNG, or WebP/i);

    const oversized = new File([new Uint8Array(10_000_001)], "big.png", { type: "image/png" });
    await expect(compressImageFile(oversized)).rejects.toThrow(/under 10 MB/i);
  });

  it("renders detective hero illustration, connected 4-step timeline, case-file cards, and hides private data", async () => {
    const element = await HomePage();
    const html = renderToStaticMarkup(element);

    // Semantic landmarks & accessibility
    expect(html).toContain("<header");
    expect(html).toContain("<nav");
    expect(html).toContain('id="main-content"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("<fieldset");
    expect(html).toContain("Advanced: Latitude &amp; Longitude coordinates");

    // Hero & animated SVG magnifying-glass scanner
    expect(html).toContain("hero-scanner-glass");
    expect(html).toContain("I lost something");
    expect(html).toContain("I found something");
    expect(html).toContain("Try demo");

    // Connected 4-step timeline
    expect(html).toContain('class="timeline"');
    expect(html).toContain("Step 1");
    expect(html).toContain("Step 4");
    expect(html).toContain("Report");
    expect(html).toContain("AI match");
    expect(html).toContain("Verify");
    expect(html).toContain("Recover");

    // Case-file cards & stamps
    expect(html).toContain('class="case-card"');
    expect(html).toContain("CASE #");
    expect(html).toContain("case-stamp");
    expect(html).toContain("JRD Tata Library (IISc Bengaluru)");
    expect(html).toContain("Use my location");

    // Ensure seeded private notes and contact emails never appear in public SSR HTML
    expect(html).not.toContain("library-desk@iisc-campus.example.in");
    expect(html).not.toContain("TI-84 calculator");
    expect(html).not.toContain("M.R.");
  });

  it("renders animated circular match meter with reason chips and Case solved card", () => {
    const ringHtml = renderToStaticMarkup(
      createElement(MatchScoreRing, {
        score: 0.94,
        reasons: ["Same category (bag)", "Matching colour (black)"],
      }),
    );
    expect(ringHtml).toContain("match-ring-svg");
    expect(ringHtml).toContain("Overall match confidence 94 percent");
    expect(ringHtml).toContain("94%");
    expect(ringHtml).toContain("Same category (bag)");

    const sampleWorkspace: WorkspaceData = {
      item: {
        id: "lost-demo-1",
        type: "lost",
        title: "Matte Black Backpack",
        description: "Lost near JRD Tata Library",
        occurredAt: "2026-12-09T15:00:00.000Z",
        location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
        imageDataUrl: null,
        attributes: null,
        analysisSource: "gemini",
        status: "recovery_arranged",
        auditLog: [],
        createdAt: "2026-12-09T15:05:00.000Z",
        updatedAt: "2026-12-09T15:05:00.000Z",
      },
      ownerPrivateInfo: {
        contactInfo: "owner@iisc-campus.example.in",
        privateNote: "Silver calculator",
        extractedPrivateDetails: [],
      },
      notifications: [],
      matches: [
        {
          match: {
            id: "match-1",
            lostItemId: "lost-demo-1",
            foundItemId: "found-demo-1",
            score: 0.94,
            breakdown: {
              attributeScore: 1,
              semanticScore: 0.92,
              timeScore: 0.8,
              locationScore: 1,
              totalScore: 0.94,
              distanceKm: 0.1,
              timeDiffHours: 1,
              reasons: ["Same category (bag)"],
              usedSemanticFallback: false,
            },
            status: "recovery_arranged",
            createdAt: "2026-12-09T15:05:00.000Z",
            updatedAt: "2026-12-09T15:05:00.000Z",
          },
          counterpartyItem: null,
          counterpartyContact: "finder@iisc-campus.example.in",
          verification: {
            status: "verified",
            attempts: 1,
            maxAttempts: 3,
            lastScore: 0.95,
            lastRationale: "Exact match",
            questions: [],
          },
          recovery: {
            id: "rec-1",
            matchId: "match-1",
            handoverPoint: "Main Gate Security Desk, IISc Bengaluru",
            pickupCode: "LFD-7A2F-9C41",
            status: "arranged",
            arrangedAt: "2026-12-09T15:10:00.000Z",
            closedAt: null,
          },
        },
      ],
    };

    const wsHtml = renderToStaticMarkup(
      createElement(WorkspacePanel, {
        activeItemId: "lost-demo-1",
        accessToken: "token",
        workspace: sampleWorkspace,
        loading: false,
        onTokenChange: () => {},
        onRefreshWorkspace: async () => {},
        onAnnounce: () => {},
      }),
    );

    expect(wsHtml).toContain("case-solved-card");
    expect(wsHtml).toContain("Case solved — Ownership Verified");
    expect(wsHtml).toContain("LFD-7A2F-9C41");
    expect(wsHtml).toContain("finder@iisc-campus.example.in");
  });

  it("renders synthetic DemoWalkthrough and respects prefers-reduced-motion in CSS", () => {
    const html = renderToStaticMarkup(
      createElement(DemoWalkthrough, { open: true, onClose: () => {} }),
    );
    expect(html).toContain("Guided Judge Walkthrough");
    expect(html).toContain("Synthetic Data Only");
    expect(html).not.toContain("library-desk@iisc-campus.example.in");

    const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
