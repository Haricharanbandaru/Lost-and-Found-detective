import { MATCHING_CONFIG } from "@/config/matching";

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function isSupportedImageMime(mime: string): boolean {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

/**
 * Compresses an uploaded browser image File onto a canvas so payloads stay small and fast.
 */
export async function compressImageFile(file: File): Promise<string> {
  if (!isSupportedImageMime(file.type)) {
    throw new Error("Please upload a JPEG, PNG, or WebP image.");
  }
  if (file.size > MATCHING_CONFIG.limits.maxSourceImageBytes) {
    throw new Error("Source image must be under 10 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode the selected image."));
      el.src = objectUrl;
    });

    const maxDim = MATCHING_CONFIG.limits.maxImageDimensionPx;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image compression is unavailable in this browser.");
    }
    ctx.drawImage(img, 0, 0, width, height);

    const outputMime = file.type === "image/png" ? "image/png" : "image/jpeg";
    let dataUrl = canvas.toDataURL(outputMime, 0.78);
    if (dataUrl.length > MATCHING_CONFIG.limits.maxImageDataUrlLength) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.55);
    }
    if (dataUrl.length > MATCHING_CONFIG.limits.maxImageDataUrlLength) {
      throw new Error("Compressed image still exceeds maximum allowed size.");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
