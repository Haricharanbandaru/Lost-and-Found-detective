import crypto from "node:crypto";
import type { AuditLogEntry, ItemRecord, MatchRecord, WorkflowStatus } from "@/domain/schemas";

export class InvalidStateTransitionError extends Error {
  readonly fromStatus: WorkflowStatus;
  readonly toStatus: WorkflowStatus;

  constructor(fromStatus: WorkflowStatus, toStatus: WorkflowStatus) {
    super(`Invalid workflow transition from "${fromStatus}" to "${toStatus}".`);
    this.name = "InvalidStateTransitionError";
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
  }
}

export const ALLOWED_TRANSITIONS: Record<WorkflowStatus, readonly WorkflowStatus[]> = {
  reported: ["analysed"],
  analysed: ["matched", "closed"],
  matched: ["verifying"],
  verifying: ["verified", "rejected", "manual_review"],
  manual_review: ["verified", "rejected"],
  verified: ["notified", "recovery_arranged"],
  rejected: ["notified", "analysed"],
  notified: ["recovery_arranged", "analysed", "closed"],
  recovery_arranged: ["closed"],
  closed: [],
};

export function canTransition(fromStatus: WorkflowStatus, toStatus: WorkflowStatus): boolean {
  return ALLOWED_TRANSITIONS[fromStatus].includes(toStatus);
}

export function assertValidTransition(fromStatus: WorkflowStatus, toStatus: WorkflowStatus): void {
  if (!canTransition(fromStatus, toStatus)) {
    throw new InvalidStateTransitionError(fromStatus, toStatus);
  }
}

export function createAuditEntry(input: {
  fromStatus: WorkflowStatus | null;
  toStatus: WorkflowStatus;
  actor: AuditLogEntry["actor"];
  action: string;
  detail: string;
  timestamp?: string;
}): AuditLogEntry {
  return {
    id: `audit-${crypto.randomUUID().slice(0, 12)}`,
    timestamp: input.timestamp ?? new Date().toISOString(),
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    actor: input.actor,
    action: input.action,
    detail: input.detail,
  };
}

export function transitionItemStatus(
  item: ItemRecord,
  toStatus: WorkflowStatus,
  meta: {
    actor: AuditLogEntry["actor"];
    action: string;
    detail: string;
  },
): ItemRecord {
  assertValidTransition(item.status, toStatus);
  const now = new Date().toISOString();
  const entry = createAuditEntry({
    fromStatus: item.status,
    toStatus,
    actor: meta.actor,
    action: meta.action,
    detail: meta.detail,
    timestamp: now,
  });
  return {
    ...item,
    status: toStatus,
    auditLog: [...item.auditLog, entry],
    updatedAt: now,
  };
}

export function transitionMatchStatus(match: MatchRecord, toStatus: WorkflowStatus): MatchRecord {
  assertValidTransition(match.status, toStatus);
  return {
    ...match,
    status: toStatus,
    updatedAt: new Date().toISOString(),
  };
}
