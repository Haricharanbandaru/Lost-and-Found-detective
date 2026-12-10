// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoWalkthrough } from "@/components/DemoWalkthrough";
import { DetectiveDashboard } from "@/components/DetectiveDashboard";
import ErrorPage from "@/app/error";
import NotFoundPage from "@/app/not-found";
import { toPublicItem } from "@/domain/schemas";
import { mapApiIssuesToFieldErrors } from "@/lib/form-validation";
import { createSeedItems } from "@/storage/seed";

const seedPublicItems = createSeedItems().map(toPublicItem);

describe("Stage 9: WCAG 2.1 AA Accessibility (Keyboard Tabs, Field Errors, Focus Management & Error Pages)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("supports WAI-ARIA arrow-key, Home, and End navigation on DemoWalkthrough tabs", async () => {
    const user = userEvent.setup();
    render(<DemoWalkthrough open onClose={vi.fn()} />);

    const tab1 = screen.getByRole("tab", { name: /1\. Report/ });
    const tab2 = screen.getByRole("tab", { name: /2\. AI Match/ });
    const tab4 = screen.getByRole("tab", { name: /4\. Recover/ });

    expect(tab1).toHaveAttribute("aria-selected", "true");
    expect(tab1).toHaveAttribute("aria-controls", "demo-tabpanel-0");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "demo-tab-0");

    tab1.focus();
    await user.keyboard("{ArrowRight}");
    expect(tab2).toHaveFocus();
    expect(tab2).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{End}");
    expect(tab4).toHaveFocus();
    expect(tab4).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{Home}");
    expect(tab1).toHaveFocus();
    expect(tab1).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowLeft}");
    expect(tab4).toHaveFocus();
  });

  it("links inline validation errors with aria-invalid/aria-describedby and moves focus to first error or new workspace", async () => {
    const user = userEvent.setup();
    Element.prototype.scrollIntoView = vi.fn();

    render(<DetectiveDashboard initialItems={seedPublicItems} />);

    // Submit empty form -> focuses #report-title and links error via aria-describedby
    await user.click(screen.getByRole("button", { name: "Submit Report" }));

    const titleInput = screen.getByLabelText("Item Title");
    expect(titleInput).toHaveAttribute("aria-invalid", "true");
    expect(titleInput).toHaveAttribute("aria-describedby", "report-title-error");
    expect(
      screen.getByText(/Enter an item title between 3 and 120 characters/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(titleInput).toHaveFocus();
    });

    // Fix invalid fields and verify focus lands on workspace heading after successful creation
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/items" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            item: { id: "lost-a11y-1", title: "Black Umbrella", status: "analysed" },
            accessToken: "a11y-token-1",
          }),
          { status: 201 },
        );
      }
      if (url === "/api/items") {
        return new Response(JSON.stringify({ items: seedPublicItems }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          item: { ...seedPublicItems[0]!, id: "lost-a11y-1", status: "analysed", auditLog: [] },
          ownerPrivateInfo: {
            contactInfo: "a11y@iisc-campus.example.in",
            privateNote: "",
            extractedPrivateDetails: [],
          },
          notifications: [],
          matches: [],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    await user.type(titleInput, "Black Umbrella");
    await user.type(
      screen.getByLabelText("Public Description"),
      "Lost black umbrella near JRD Tata Library main entrance.",
    );
    await user.type(screen.getByLabelText(/Contact Email or Phone/), "a11y@iisc-campus.example.in");
    await user.click(screen.getByRole("button", { name: "Submit Report" }));

    const wsHeading = screen.getByRole("heading", { name: "Case Workspace" });
    expect(wsHeading).toHaveAttribute("tabindex", "-1");
    await waitFor(() => {
      expect(wsHeading).toHaveFocus();
    });

    // Map Zod issues utility check
    const mapped = mapApiIssuesToFieldErrors([
      { path: "location.lat", message: "Bad lat" },
      { path: "contactInfo", message: "Bad contact" },
    ]);
    expect(mapped.lat).toBe("Bad lat");
    expect(mapped.contactInfo).toBe("Bad contact");
  });

  it("renders accessible error and not-found recovery pages without leaking internal details", async () => {
    const resetFn = vi.fn();
    const { rerender } = render(<ErrorPage error={new Error("SECRET_DB_STACK")} reset={resetFn} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Something went wrong/i);
    expect(screen.queryByText(/SECRET_DB_STACK/)).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(resetFn).toHaveBeenCalledTimes(1);

    rerender(<NotFoundPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /case file could not be located/i,
    );
    expect(screen.getByRole("link", { name: /Return to Lost & Found Detective/i })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
