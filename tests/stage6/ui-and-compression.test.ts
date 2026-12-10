import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import HomePage from "@/app/page";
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

  it("renders semantic accessible landmarks, Bangalore defaults, Use my location button, and hides private fields in SSR HTML", async () => {
    const element = await HomePage();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("<header");
    expect(html).toContain("<nav");
    expect(html).toContain('id="main-content"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('for="report-title"');
    expect(html).toContain('for="report-description"');
    expect(html).toContain('for="report-image"');
    expect(html).toContain("Use my location");
    expect(html).toContain("JRD Tata Library (IISc Bengaluru)");
    expect(html).toContain("Matte Black Fjallraven Backpack near JRD Tata Library");

    // Ensure seeded private notes and contact emails never appear in public SSR HTML
    expect(html).not.toContain("library-desk@iisc-campus.example.in");
    expect(html).not.toContain("TI-84 calculator");
    expect(html).not.toContain("M.R.");
  });
});
