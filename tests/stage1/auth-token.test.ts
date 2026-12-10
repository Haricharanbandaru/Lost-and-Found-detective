import { describe, expect, it } from "vitest";
import {
  authorizeItemAccess,
  authorizeReviewerSecret,
  createAccessToken,
  verifyAccessToken,
} from "@/lib/auth-token";

const TEST_SECRET = "test-signing-secret-with-at-least-32-chars";

describe("signed access tokens", () => {
  it("creates and verifies a valid reporter token", () => {
    const token = createAccessToken(
      { itemId: "item-123", role: "reporter", nowSeconds: 1_700_000_000 },
      TEST_SECRET,
    );
    const payload = verifyAccessToken(token, {
      nowSeconds: 1_700_000_010,
      secret: TEST_SECRET,
    });
    expect(payload).not.toBeNull();
    expect(payload?.itemId).toBe("item-123");
    expect(payload?.role).toBe("reporter");
  });

  it("rejects tampered tokens", () => {
    const token = createAccessToken({ itemId: "item-123", role: "reporter" }, TEST_SECRET);
    const tampered = `${token.slice(0, -4)}xxxx`;
    expect(verifyAccessToken(tampered, { secret: TEST_SECRET })).toBeNull();
  });

  it("rejects expired tokens", () => {
    const token = createAccessToken(
      { itemId: "item-123", role: "reporter", nowSeconds: 1_000, ttlSeconds: 60 },
      TEST_SECRET,
    );
    expect(verifyAccessToken(token, { nowSeconds: 1_061, secret: TEST_SECRET })).toBeNull();
  });

  it("returns 401 when token is missing and 403 when token belongs to another item", () => {
    const missingAuth = authorizeItemAccess(new Headers(), ["item-123"], TEST_SECRET);
    expect(missingAuth).toEqual({
      ok: false,
      status: 401,
      error: "Access token required for this record.",
    });

    const otherToken = createAccessToken({ itemId: "item-999", role: "reporter" }, TEST_SECRET);
    const headers = new Headers({ "x-access-token": otherToken });
    const wrongItemAuth = authorizeItemAccess(headers, ["item-123"], TEST_SECRET);
    expect(wrongItemAuth).toEqual({
      ok: false,
      status: 403,
      error: "You are not authorized to access this record.",
    });
  });

  it("authorizes access when token matches an allowed item id", () => {
    const token = createAccessToken({ itemId: "item-123", role: "claimant" }, TEST_SECRET);
    const headers = new Headers({ authorization: `Bearer ${token}` });
    const auth = authorizeItemAccess(headers, ["item-123", "item-456"], TEST_SECRET);
    expect(auth.ok).toBe(true);
    if (auth.ok) {
      expect(auth.payload.itemId).toBe("item-123");
    }
  });

  it("verifies server-side reviewer secrets with timing-safe comparison", () => {
    expect(authorizeReviewerSecret(new Headers(), TEST_SECRET)).toBe(false);
    expect(authorizeReviewerSecret(new Headers({ "x-reviewer-secret": "short" }), "short")).toBe(
      false,
    );
    expect(
      authorizeReviewerSecret(
        new Headers({ "x-reviewer-secret": "wrong-reviewer-secret-value-1234" }),
        TEST_SECRET,
      ),
    ).toBe(false);
    expect(
      authorizeReviewerSecret(new Headers({ "x-reviewer-secret": TEST_SECRET }), TEST_SECRET),
    ).toBe(true);
  });
});
