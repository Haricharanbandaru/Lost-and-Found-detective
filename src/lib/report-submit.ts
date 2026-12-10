"use client";

import { ApiErrorResponseSchema, CreateItemResponseSchema } from "@/domain/api-schemas";
import {
  focusFirstInvalidReportField,
  mapApiIssuesToFieldErrors,
  type ReportFieldErrors,
} from "@/lib/form-validation";
import { compressImageFile } from "@/lib/image-compress";

export interface ReportCreatedPayload {
  item: { id: string; title: string; status: string };
  accessToken: string;
}

export class ReportApiValidationError extends Error {
  readonly fieldErrors: ReportFieldErrors;

  constructor(message: string, fieldErrors: ReportFieldErrors) {
    super(message);
    this.fieldErrors = fieldErrors;
  }
}

async function submitReportRequest(payload: Record<string, unknown>) {
  const response = await fetch("/api/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errParsed = ApiErrorResponseSchema.safeParse(json);
    const msg =
      errParsed.success && errParsed.data.error ? errParsed.data.error : "Failed to submit report.";
    const fieldErrors = errParsed.success ? mapApiIssuesToFieldErrors(errParsed.data.issues) : {};
    throw new ReportApiValidationError(msg, fieldErrors);
  }
  return CreateItemResponseSchema.parse(json);
}

export async function processUploadedImageFile(
  event: React.ChangeEvent<HTMLInputElement>,
  setImageDataUrl: (val: string | null) => void,
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void,
) {
  const file = event.target.files?.[0];
  if (!file) {
    setImageDataUrl(null);
    return;
  }
  try {
    setImageDataUrl(await compressImageFile(file));
    onAnnounce("Image compressed and attached cleanly.", "info");
  } catch (error) {
    setImageDataUrl(null);
    onAnnounce(error instanceof Error ? error.message : "Could not process image.", "error");
  }
}

export async function submitAndResetReport(args: {
  payload: Record<string, unknown>;
  setSubmitting: (val: boolean) => void;
  setFieldErrors: (errs: ReportFieldErrors) => void;
  onCreated: (payload: ReportCreatedPayload) => void;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
  resetFormFields: () => void;
}) {
  args.setSubmitting(true);
  try {
    const data = await submitReportRequest(args.payload);
    args.setFieldErrors({});
    args.onCreated({ item: data.item, accessToken: data.accessToken });
    args.onAnnounce(
      `Report submitted and agent reached status "${data.item.status}". Case workspace opened.`,
      "success",
    );
    args.resetFormFields();
  } catch (error) {
    if (error instanceof ReportApiValidationError && Object.keys(error.fieldErrors).length > 0) {
      args.setFieldErrors(error.fieldErrors);
      focusFirstInvalidReportField(error.fieldErrors);
    }
    args.onAnnounce(error instanceof Error ? error.message : "Submission failed.", "error");
  } finally {
    args.setSubmitting(false);
  }
}
