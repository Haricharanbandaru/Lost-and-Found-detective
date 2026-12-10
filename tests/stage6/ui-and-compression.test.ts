import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import HomePage from "@/app/page";
import { DemoWalkthrough } from "@/components/DemoWalkthrough";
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

  it("renders hero CTAs, 4-step flow, grouped form, Advanced coordinates, category icons, and hides private data", async () => {
    const element = await HomePage();
    const html = renderToStaticMarkup(element);

    // Semantic landmarks & accessibility
    expect(html).toContain("<header");
    expect(html).toContain("<nav");
    expect(html).toContain('id="main-content"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("<fieldset");
    expect(html).toContain("<legend>1. What happened</legend>");
    expect(html).toContain("<legend>2. Where &amp; when</legend>");
    expect(html).toContain("<legend>3. Privacy &amp; photo</legend>");
    expect(html).toContain("Advanced: Latitude &amp; Longitude coordinates");

    // Hero & 4-step flow
    expect(html).toContain("I lost something");
    expect(html).toContain("I found something");
    expect(html).toContain("Try demo");
    expect(html).toContain("Report");
    expect(html).toContain("AI match");
    expect(html).toContain("Verify");
    expect(html).toContain("Recover");

    // Bangalore campus defaults & Use my location
    expect(html).toContain("Use my location");
    expect(html).toContain("JRD Tata Library (IISc Bengaluru)");
    expect(html).toContain("Matte Black Fjallraven Backpack near JRD Tata Library");

    // Responsive grid & category SVG icon
    expect(html).toContain('class="items-grid"');
    expect(html).toContain("<svg");

    // Ensure seeded private notes and contact emails never appear in public SSR HTML
    expect(html).not.toContain("library-desk@iisc-campus.example.in");
    expect(html).not.toContain("TI-84 calculator");
    expect(html).not.toContain("M.R.");
  });

  it("renders synthetic DemoWalkthrough without exposing real user records", () => {
    const html = renderToStaticMarkup(
      createElement(DemoWalkthrough, { open: true, onClose: () => {} }),
    );
    expect(html).toContain("Guided Judge Walkthrough");
    expect(html).toContain("Synthetic Data Only");
    expect(html).toContain("1. Report");
    expect(html).toContain("2. AI Match");
    expect(html).toContain("3. Verify");
    expect(html).toContain("4. Recover");
    expect(html).not.toContain("library-desk@iisc-campus.example.in");
  });
});
