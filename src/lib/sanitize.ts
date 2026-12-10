import { MATCHING_CONFIG } from "@/config/matching";

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+)?(previous|above|prior)\s+instructions?/gi,
  /disregard\s+(all\s+|any\s+)?(previous|above|prior)\s+instructions?/gi,
  /you\s+are\s+now\s+/gi,
  /<\s*\/?\s*(system|assistant|user|prompt|instruction)[^>]*>/gi,
  /^\s*(system|developer|assistant)\s*:/gim,
];

/**
 * Strips control characters and neutralizes common prompt-injection markers
 * before embedding user text inside Gemini prompts.
 */
export function sanitizeUntrustedText(raw: string, maxLength = 1200): string {
  const withoutControl = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ");
  let neutralized = withoutControl;
  for (const pattern of INJECTION_PATTERNS) {
    neutralized = neutralized.replace(pattern, "[redacted-instruction]");
  }
  return neutralized.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

/**
 * Wraps untrusted user input in unambiguous XML delimiters so the model treats it as data.
 */
export function wrapUntrustedXml(tag: string, raw: string, maxLength = 1200): string {
  const safeTag = tag.replace(/[^a-zA-Z0-9_-]/g, "");
  const clean = sanitizeUntrustedText(raw, maxLength).replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<${safeTag}>\n${clean}\n</${safeTag}>`;
}

export type SupportedImageMime = "image/jpeg" | "image/png" | "image/webp";

const IMAGE_DATA_URL_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

export interface ParsedImageDataUrl {
  mimeType: SupportedImageMime;
  base64Data: string;
  byteLength: number;
}

function hasExpectedMagicBytes(mimeType: SupportedImageMime, bytes: Buffer): boolean {
  if (bytes.length < 12) {
    return false;
  }
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  // WebP: RIFF....WEBP
  return (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

/**
 * Validates image MIME type, decoded byte limit, and magic bytes.
 */
export function parseAndValidateImageDataUrl(dataUrl: string): ParsedImageDataUrl {
  if (dataUrl.length > MATCHING_CONFIG.limits.maxImageDataUrlLength) {
    throw new Error("Image payload exceeds maximum allowed size.");
  }
  const match = IMAGE_DATA_URL_REGEX.exec(dataUrl.trim());
  if (!match) {
    throw new Error("Image must be a valid base64 JPEG, PNG, or WebP data URL.");
  }
  const mimeType = match[1] as SupportedImageMime;
  const base64Data = match[2] ?? "";
  const decoded = Buffer.from(base64Data, "base64");
  if (decoded.byteLength === 0 || decoded.byteLength > MATCHING_CONFIG.limits.maxImageBytes) {
    throw new Error(
      `Image must be non-empty and under ${Math.floor(MATCHING_CONFIG.limits.maxImageBytes / 1000)} KB.`,
    );
  }
  if (!hasExpectedMagicBytes(mimeType, decoded)) {
    throw new Error("Image file signature does not match declared MIME type.");
  }
  return {
    mimeType,
    base64Data,
    byteLength: decoded.byteLength,
  };
}

/**
 * Prevents internal stack traces, paths, or secret values from leaking to API clients.
 */
export function toSafeErrorMessage(
  error: unknown,
  fallback = "Request could not be completed.",
): string {
  if (error instanceof Error) {
    const msg = error.message;
    if (
      msg.includes("GEMINI_API_KEY") ||
      msg.includes("FIREBASE_") ||
      msg.includes("AUTH_SECRET") ||
      msg.includes("C:\\") ||
      msg.includes("/Users/") ||
      msg.includes("node_modules")
    ) {
      return fallback;
    }
    return msg.slice(0, 200);
  }
  return fallback;
}
