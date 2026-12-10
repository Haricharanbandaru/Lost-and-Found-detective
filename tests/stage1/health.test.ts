import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns ok status and active Gemini/storage configuration without leaking secrets", async () => {
    const res = await GET(new Request("http://localhost/api/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.status).toBe("ok");
    expect(body.geminiModel).toBe("gemini-3.8-flash");
    expect(body.embeddingModel).toBe("gemini-embedding-2");
    expect(body.storageBackend).toBe("memory");
    expect(body).not.toHaveProperty("GEMINI_API_KEY");
  });
});
