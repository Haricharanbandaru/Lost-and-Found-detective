import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAuditEntry } from "@/agent/state-machine";
import { runDetectiveWorkflowForNewReport } from "@/agent/detective-agent";
import {
  CreateItemInputSchema,
  toPublicItem,
  type ItemRecord,
  type ItemType,
} from "@/domain/schemas";
import { MATCHING_CONFIG } from "@/config/matching";
import { enforceRateLimit, handleApiError, readJsonBody } from "@/lib/api-helpers";
import { createAccessToken } from "@/lib/auth-token";
import { getRepository } from "@/storage";

export async function GET(request: Request) {
  const rateLimited = enforceRateLimit(request.headers, "items:list", 60, 60_000);
  if (rateLimited) {
    return rateLimited;
  }
  try {
    const url = new URL(request.url);
    const typeParam = url.searchParams.get("type");
    const filter: { type?: ItemType } | undefined =
      typeParam === "lost" || typeParam === "found" ? { type: typeParam } : undefined;
    const repo = getRepository();
    const items = await repo.listItems(filter);
    return NextResponse.json({
      items: items.map(toPublicItem),
    });
  } catch (error) {
    return handleApiError(error, 500, "items:list");
  }
}

export async function POST(request: Request) {
  const rateLimited = enforceRateLimit(request.headers, "items:create", 20, 60_000);
  if (rateLimited) {
    return rateLimited;
  }

  try {
    const body = await readJsonBody(request, MATCHING_CONFIG.limits.maxItemBodyBytes);
    const parsed = CreateItemInputSchema.parse(body);
    const repo = getRepository();
    const now = new Date().toISOString();
    const id = `${parsed.type}-${crypto.randomUUID().slice(0, 12)}`;

    const initialItem: ItemRecord = {
      id,
      type: parsed.type,
      title: parsed.title,
      description: parsed.description,
      occurredAt: parsed.occurredAt,
      location: parsed.location,
      contactInfo: parsed.contactInfo,
      privateNote: parsed.privateNote,
      imageDataUrl: parsed.imageDataUrl ?? null,
      attributes: null,
      embedding: null,
      analysisSource: null,
      status: "reported",
      auditLog: [
        createAuditEntry({
          fromStatus: null,
          toStatus: "reported",
          actor: "user",
          action: "report_created",
          detail: `Submitted ${parsed.type} item report.`,
          timestamp: now,
        }),
      ],
      createdAt: now,
      updatedAt: now,
    };

    await repo.createItem(initialItem);
    const workflowResult = await runDetectiveWorkflowForNewReport(id, repo);
    const accessToken = createAccessToken({ itemId: id, role: "reporter" });

    return NextResponse.json(
      {
        item: toPublicItem(workflowResult.item),
        accessToken,
        matches: workflowResult.matches,
        verificationQuestions: workflowResult.verificationQuestions,
        notifications: workflowResult.notifications,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, 500, "items:create");
  }
}
