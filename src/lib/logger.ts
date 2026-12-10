const REDACT_KEYS = [
  "contactInfo",
  "privateNote",
  "privateDetails",
  "expectedAnswerHint",
  "pickupCode",
  "accessToken",
  "apiKey",
  "secret",
];

function scrubMessage(raw: string): string {
  let out = raw;
  // Redact email addresses and secret-like assignments
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]");
  out = out.replace(
    /(GEMINI_API_KEY|AUTH_SECRET|REVIEWER_SECRET|FIREBASE_PRIVATE_KEY)\s*=\s*\S+/gi,
    "$1=[redacted]",
  );
  out = out.replace(/LFD-[A-Z0-9]{4}-[A-Z0-9]{4}/gi, "LFD-****-****");
  for (const key of REDACT_KEYS) {
    out = out.replace(new RegExp(`("${key}"\\s*:\\s*)"[^"]*"`, "gi"), '$1"[redacted]"');
  }
  return out.slice(0, 300);
}

export function logSafeError(scope: string, error: unknown): void {
  const detail =
    error instanceof Error
      ? `${error.name}: ${scrubMessage(error.message)}`
      : scrubMessage(String(error));
  console.error(`[${scope}] ${detail}`);
}

export function logSafeWarn(scope: string, message: string): void {
  console.warn(`[${scope}] ${scrubMessage(message)}`);
}
