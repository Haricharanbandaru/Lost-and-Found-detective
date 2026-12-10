import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Lost & Found Detective End-to-End Workflow", () => {
  test("completes full report -> AI match -> verify -> recover lifecycle with zero axe or CSP violations", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Every lost item leaves a clue/i }),
    ).toBeVisible();

    // Baseline axe WCAG 2.1 AA scan
    const initialAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(initialAxe.violations).toEqual([]);

    // Exercise Try demo walkthrough
    await page.getByRole("button", { name: "Try demo" }).click();
    await expect(page.getByRole("heading", { name: "Guided Judge Walkthrough" })).toBeVisible();
    await page.getByRole("button", { name: "Next step" }).click();
    await page.getByRole("button", { name: "Close demo" }).click();

    // 1. Report a Found Item
    await page.getByRole("button", { name: "I found something" }).click();
    await page.getByLabel("Item Title").fill("Emerald Insulated Tumbler near Prakruthi");
    await page
      .getByLabel("Public Description")
      .fill("Found an emerald green steel tumbler bottle near Prakruthi entrance desk.");
    await page.getByRole("button", { name: "Prakruthi Cafeteria (IISc Bengaluru)" }).click();
    await page
      .getByLabel(/Private Verification Detail/)
      .fill("Engraved lotus emblem and serial X42 on base");
    await page.getByLabel(/Contact Email or Phone/).fill("finder-e2e@iisc-campus.example.in");
    await page.getByRole("button", { name: "Submit Report" }).click();

    // Wait for found case workspace to load automatically
    const workspaceSection = page.getByRole("region", { name: "Case Workspace" });
    await expect(workspaceSection.getByText("finder-e2e@iisc-campus.example.in")).toBeVisible();
    const foundId = (await workspaceSection.locator("code").first().textContent())?.trim() ?? "";
    const foundToken = await page.evaluate(
      () => window.sessionStorage.getItem("lfd_active_access_token") ?? "",
    );
    expect(foundId.length).toBeGreaterThan(5);
    expect(foundToken.length).toBeGreaterThan(20);

    // 2. Report matching Lost Item
    await page.getByRole("button", { name: "I lost something" }).click();
    await page.getByLabel("Item Title").fill("Emerald Steel Tumbler Bottle");
    await page
      .getByLabel("Public Description")
      .fill("Lost my emerald green insulated tumbler bottle outside Prakruthi cafeteria.");
    await page.getByRole("button", { name: "Prakruthi Cafeteria (IISc Bengaluru)" }).click();
    await page
      .getByLabel(/Private Verification Detail/)
      .fill("Has engraved lotus emblem serial X42");
    await page.getByLabel(/Contact Email or Phone/).fill("claimant-e2e@iisc-campus.example.in");
    await page.getByRole("button", { name: "Submit Report" }).click();

    // Wait for Lost case workspace + match verification form to open automatically
    await expect(workspaceSection.locator("code").first()).toHaveText(/^lost-/);
    await expect(
      workspaceSection.getByText("Emerald Insulated Tumbler near Prakruthi"),
    ).toBeVisible();
    const answerInputs = workspaceSection.locator('input[id^="q-"]');
    const count = await answerInputs.count();
    expect(count).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < count; i += 1) {
      await answerInputs.nth(i).fill("Engraved lotus emblem and serial X42 on base");
      await expect(answerInputs.nth(i)).toHaveValue("Engraved lotus emblem and serial X42 on base");
    }
    const [verifyRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes("/verify") && res.request().method() === "POST",
      ),
      workspaceSection.getByRole("button", { name: "Submit Verification Answers" }).click(),
    ]);
    expect(verifyRes.status()).toBe(200);

    // 3. Ownership Verified -> Contact unlocked -> Arrange recovery
    await expect(
      workspaceSection.getByRole("heading", { name: /Case solved — Ownership Verified/i }),
    ).toBeVisible();
    await expect(workspaceSection.getByText("finder-e2e@iisc-campus.example.in")).toBeVisible();

    await workspaceSection.getByRole("button", { name: /Arrange Recovery/i }).click();
    const pickupCodePill = workspaceSection.locator(".pickup-code-pill");
    await expect(pickupCodePill).toBeVisible();
    const pickupCode = (await pickupCodePill.textContent())?.trim() ?? "";
    expect(pickupCode).toMatch(/^LFD-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // 4. Switch to Found-holder workspace via lookup accordion and close case with pickup code
    await workspaceSection
      .locator("summary", { hasText: /Open an existing case with Item ID/i })
      .click();
    await workspaceSection.getByLabel("Case Item ID").fill(foundId);
    await workspaceSection.getByLabel("Signed Access Token").fill(foundToken);
    await workspaceSection.getByRole("button", { name: "Load Protected Case" }).click();

    await expect(workspaceSection.getByText("****-****")).toBeVisible();
    await workspaceSection.getByLabel(/Confirm Claimant's One-Time Pickup Code/i).fill(pickupCode);
    await workspaceSection.getByRole("button", { name: "Confirm Handover & Close" }).click();

    await expect(
      workspaceSection.getByRole("heading", { name: /Case solved — Item Recovered/i }),
    ).toBeVisible();

    // Final axe scan after interactive case-solved state
    const finalAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(finalAxe.violations).toEqual([]);

    // Mobile / 200% zoom viewport reflow check (zero horizontal overflow & zero axe violations)
    await page.setViewportSize({ width: 375, height: 812 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow).toBe(false);
    const mobileAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(mobileAxe.violations).toEqual([]);

    // Forced-colors mode scan
    await page.emulateMedia({ forcedColors: "active" });
    const forcedColorsAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(forcedColorsAxe.violations).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Accessible 404 not-found page check
    const notFoundRes = await page.goto("/missing-case-page");
    expect(notFoundRes?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: /This case file could not be located/i }),
    ).toBeVisible();
    const notFoundAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(notFoundAxe.violations).toEqual([]);
  });
});
