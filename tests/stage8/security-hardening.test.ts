import { describe, expect, it, vi } from "vitest";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getItemById } from "@/app/api/items/[id]/route";
import { GET as getWorkspace } from "@/app/api/items/[id]/workspace/route";
import { GET as listItems, POST as createItem } from "@/app/api/items/route";
import { POST as recoverMatch } from "@/app/api/matches/[id]/recover/route";
import { POST as reviewMatch } from "@/app/api/matches/[id]/review/route";
import { GET as listMatches } from "@/app/api/matches/route";
import { GET as getMatchById } from "@/app/api/matches/[id]/route";
import { POST as verifyMatch } from "@/app/api/matches/[id]/verify/route";
import { POST as markNotificationRead } from "@/app/api/notifications/[id]/read/route";
import { handleApiError, readJsonBody } from "@/lib/api-helpers";
import { createAccessToken, verifyAccessToken } from "@/lib/auth-token";
import {
  DEFAULT_FIREBASE_PROJECT_ID,
  isFirestoreConfigured,
  resolveFirebaseProjectId,
} from "@/lib/env";
import { logSafeError, logSafeWarn } from "@/lib/logger";
import {
  checkRateLimit,
  getClientRateLimitKey,
  getRateLimiterBucketCountForTests,
  resetRateLimiterForTests,
} from "@/lib/rate-limit";
import { buildContentSecurityPolicy, proxy } from "@/proxy";
import { NextRequest } from "next/server";

describe("Stage 8: Security Hardening (Rate Limiter, Body Limits, Nonce CSP, Secrets, Errors)", () => {
  it("uses the rightmost proxy-appended x-forwarded-for IP and bounds bucket map size", () => {
    resetRateLimiterForTests();
    const spoofedHeaders = new Headers({
      "x-forwarded-for": "1.2.3.4, 198.51.100.42",
    });
    expect(getClientRateLimitKey(spoofedHeaders, "test")).toBe("test:198.51.100.42");

    const realIpOnly = new Headers({ "x-real-ip": "203.0.113.9" });
    expect(getClientRateLimitKey(realIpOnly, "test")).toBe("test:203.0.113.9");
    expect(getClientRateLimitKey(new Headers(), "test")).toBe("test:local");

    for (let i = 0; i < 2150; i += 1) {
      checkRateLimit(`ip-${i}`, { limit: 5, windowMs: 1000, nowMs: 1_000_000 + i });
    }
    expect(getRateLimiterBucketCountForTests()).toBeLessThanOrEqual(2000);
  });

  it("enforces rate limits across all public and match GET/POST API endpoints", async () => {
    resetRateLimiterForTests();
    const ip = { "x-forwarded-for": "203.0.113.77" };

    let healthStatus = 200;
    for (let i = 0; i < 61; i += 1) {
      healthStatus = (await getHealth(new Request("http://localhost/api/health", { headers: ip })))
        .status;
    }
    expect(healthStatus).toBe(429);

    let itemsStatus = 200;
    for (let i = 0; i < 61; i += 1) {
      itemsStatus = (await listItems(new Request("http://localhost/api/items", { headers: ip })))
        .status;
    }
    expect(itemsStatus).toBe(429);

    let matchesStatus = 200;
    for (let i = 0; i < 61; i += 1) {
      matchesStatus = (
        await listMatches(new Request("http://localhost/api/matches", { headers: ip }))
      ).status;
    }
    expect(matchesStatus).toBe(429);

    let singleItemStatus = 404;
    for (let i = 0; i < 61; i += 1) {
      singleItemStatus = (
        await getItemById(new Request("http://localhost/api/items/missing", { headers: ip }), {
          params: Promise.resolve({ id: "missing" }),
        })
      ).status;
    }
    expect(singleItemStatus).toBe(429);

    let wsStatus = 401;
    for (let i = 0; i < 61; i += 1) {
      wsStatus = (
        await getWorkspace(
          new Request("http://localhost/api/items/missing/workspace", { headers: ip }),
          {
            params: Promise.resolve({ id: "missing" }),
          },
        )
      ).status;
    }
    expect(wsStatus).toBe(429);

    let matchGetStatus = 404;
    for (let i = 0; i < 61; i += 1) {
      matchGetStatus = (
        await getMatchById(new Request("http://localhost/api/matches/missing", { headers: ip }), {
          params: Promise.resolve({ id: "missing" }),
        })
      ).status;
    }
    expect(matchGetStatus).toBe(429);

    let notifStatus = 401;
    for (let i = 0; i < 41; i += 1) {
      notifStatus = (
        await markNotificationRead(
          new Request("http://localhost/api/notifications/n1/read", {
            method: "POST",
            headers: ip,
          }),
          { params: Promise.resolve({ id: "n1" }) },
        )
      ).status;
    }
    expect(notifStatus).toBe(429);

    let verifyStatus = 404;
    for (let i = 0; i < 16; i += 1) {
      verifyStatus = (
        await verifyMatch(
          new Request("http://localhost/api/matches/missing/verify", {
            method: "POST",
            headers: ip,
          }),
          { params: Promise.resolve({ id: "missing" }) },
        )
      ).status;
    }
    expect(verifyStatus).toBe(429);

    let reviewStatus = 404;
    for (let i = 0; i < 16; i += 1) {
      reviewStatus = (
        await reviewMatch(
          new Request("http://localhost/api/matches/missing/review", {
            method: "POST",
            headers: ip,
          }),
          { params: Promise.resolve({ id: "missing" }) },
        )
      ).status;
    }
    expect(reviewStatus).toBe(429);

    let recoverStatus = 404;
    for (let i = 0; i < 21; i += 1) {
      recoverStatus = (
        await recoverMatch(
          new Request("http://localhost/api/matches/missing/recover", {
            method: "POST",
            headers: ip,
          }),
          { params: Promise.resolve({ id: "missing" }) },
        )
      ).status;
    }
    expect(recoverStatus).toBe(429);
  });

  it("rejects oversized request payloads with 413 before JSON parsing", async () => {
    resetRateLimiterForTests();
    const overHeaderReq = new Request("http://localhost/api/items", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "5000000" },
      body: "{}",
    });
    expect((await createItem(overHeaderReq)).status).toBe(413);

    const largeBody = JSON.stringify({ pad: "x".repeat(40_000) });
    await expect(
      readJsonBody(
        new Request("http://localhost/api/matches/m1/review", { method: "POST", body: largeBody }),
        32_768,
      ),
    ).rejects.toMatchObject({ status: 413 });

    await expect(
      readJsonBody(
        new Request("http://localhost/api/matches/m1/review", {
          method: "POST",
          body: "{not-json",
        }),
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("requires AUTH_SECRET in runtime production and validates tokens strictly", () => {
    try {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("NEXT_PHASE", "");
      vi.stubEnv("AUTH_SECRET", "");
      expect(() => createAccessToken({ itemId: "item-1", role: "reporter" })).toThrow(
        /AUTH_SECRET/,
      );

      vi.stubEnv("NEXT_PHASE", "phase-production-build");
      expect(() => createAccessToken({ itemId: "item-1", role: "reporter" })).not.toThrow();

      expect(
        verifyAccessToken("malformed-no-dot", { secret: "explicit-secret-16chars" }),
      ).toBeNull();
      expect(verifyAccessToken("a.b.c", { secret: "explicit-secret-16chars" })).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("emits nonce-based CSP without unsafe-inline in script-src plus HSTS", () => {
    const prodCsp = buildContentSecurityPolicy("abc123", { isDev: false, isHttps: true });
    expect(prodCsp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(prodCsp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(prodCsp).toContain("upgrade-insecure-requests");

    const req = new NextRequest("https://lost-found.example/api/health", {
      headers: { "x-forwarded-proto": "https" },
    });
    const res = proxy(req);
    expect(res.headers.get("Strict-Transport-Security")).toBe(
      "max-age=31536000; includeSubDomains",
    );
    const csp = res.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it("never returns internal error messages or unmasked secrets in logs or API errors", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const unexpectedRes = handleApiError(
      new Error(
        "Firestore gRPC failure for GEMINI_API_KEY=AIzaSecretValue user@example.com LFD-AA11-BB22",
      ),
      500,
      "test-scope",
    );
    expect(unexpectedRes.status).toBe(500);
    const body = (await unexpectedRes.json()) as { error: string };
    expect(body.error).toBe("Internal server error.");
    expect(errSpy).toHaveBeenCalledTimes(1);
    const logged = String(errSpy.mock.calls[0]?.[0] ?? "");
    expect(logged).not.toContain("AIzaSecretValue");
    expect(logged).not.toContain("user@example.com");
    expect(logged).not.toContain("LFD-AA11-BB22");

    logSafeError("test-obj", { message: "secret=topsecret", apiKey: "hide-me" });
    logSafeWarn("test-warn", "user test@domain.in pickup LFD-12AB-34CD");
    expect(warnSpy.mock.calls[0]?.[0]).toContain("[redacted-email]");
    expect(warnSpy.mock.calls[0]?.[0]).toContain("LFD-****-****");
  });

  it("supports Firestore ADC project fallback when no private key is configured", () => {
    expect(isFirestoreConfigured({ STORAGE_BACKEND: "firestore" } as never)).toBe(true);
    expect(resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: "" } as never)).toBe(
      DEFAULT_FIREBASE_PROJECT_ID,
    );
    expect(resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: "custom-proj" } as never)).toBe(
      "custom-proj",
    );
  });
});
