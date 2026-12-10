"use client";

import { useEffect, useState } from "react";
import { MATCHING_CONFIG } from "@/config/matching";
import { ApiErrorResponseSchema, CreateItemResponseSchema } from "@/domain/api-schemas";
import type { ItemType } from "@/domain/schemas";
import { compressImageFile } from "@/lib/image-compress";

export interface ReportCreatedPayload {
  item: { id: string; title: string; status: string };
  accessToken: string;
}

export const LOCATION_PRESETS = [
  { label: "JRD Tata Library (IISc Bengaluru)", lat: 13.0219, lng: 77.5671 },
  { label: "Prakruthi Cafeteria (IISc Bengaluru)", lat: 13.0176, lng: 77.5655 },
  { label: "CSA Engineering Quad (IISc Bengaluru)", lat: 13.0235, lng: 77.5648 },
] as const;

function useLocalOccurredAtDefault(setOccurredAt: (val: string) => void) {
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) {
        return;
      }
      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      setOccurredAt(now.toISOString().slice(0, 16));
    });
    return () => {
      active = false;
    };
  }, [setOccurredAt]);
}

function useReportLocationState(
  onAnnounce: (msg: string, tone?: "info" | "success" | "error") => void,
) {
  const [locationName, setLocationName] = useState<string>(MATCHING_CONFIG.defaults.locationName);
  const [lat, setLat] = useState(String(MATCHING_CONFIG.defaults.lat));
  const [lng, setLng] = useState(String(MATCHING_CONFIG.defaults.lng));
  const [locating, setLocating] = useState(false);

  function applyPreset(preset: (typeof LOCATION_PRESETS)[number]) {
    setLocationName(preset.label);
    setLat(String(preset.lat));
    setLng(String(preset.lng));
  }

  function handleUseMyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      onAnnounce("Geolocation is not supported by your browser.", "error");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude.toFixed(6));
        setLng(position.coords.longitude.toFixed(6));
        if (!locationName.trim()) {
          setLocationName("Current GPS Location");
        }
        setLocating(false);
        onAnnounce("Updated coordinates from your browser location.", "success");
      },
      (err) => {
        setLocating(false);
        onAnnounce(
          err.message || "Unable to access your location. You can pick a campus preset instead.",
          "error",
        );
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return {
    locationName,
    setLocationName,
    lat,
    setLat,
    lng,
    setLng,
    locating,
    applyPreset,
    handleUseMyLocation,
  };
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
    throw new Error(
      errParsed.success && errParsed.data.error ? errParsed.data.error : "Failed to submit report.",
    );
  }
  return CreateItemResponseSchema.parse(json);
}

async function processUploadedImage(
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

async function submitAndResetReport(args: {
  payload: Record<string, unknown>;
  setSubmitting: (val: boolean) => void;
  onCreated: (payload: ReportCreatedPayload) => void;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
  resetFormFields: () => void;
}) {
  args.setSubmitting(true);
  try {
    const data = await submitReportRequest(args.payload);
    args.onCreated({ item: data.item, accessToken: data.accessToken });
    args.onAnnounce(
      `Report submitted and agent reached status "${data.item.status}". Case workspace opened.`,
      "success",
    );
    args.resetFormFields();
  } catch (error) {
    args.onAnnounce(error instanceof Error ? error.message : "Submission failed.", "error");
  } finally {
    args.setSubmitting(false);
  }
}

export function useReportForm(params: {
  selectedType: ItemType;
  onCreated: (payload: ReportCreatedPayload) => void;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState("2026-12-10T12:00");
  const [contactInfo, setContactInfo] = useState("");
  const [privateNote, setPrivateNote] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const loc = useReportLocationState(params.onAnnounce);

  useLocalOccurredAtDefault(setOccurredAt);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitAndResetReport({
      payload: {
        type: params.selectedType,
        title,
        description,
        occurredAt: new Date(occurredAt).toISOString(),
        location: { name: loc.locationName, lat: Number(loc.lat), lng: Number(loc.lng) },
        contactInfo,
        privateNote,
        ...(imageDataUrl ? { imageDataUrl } : {}),
      },
      setSubmitting,
      onCreated: params.onCreated,
      onAnnounce: params.onAnnounce,
      resetFormFields: () => {
        setTitle("");
        setDescription("");
        setPrivateNote("");
        setImageDataUrl(null);
      },
    });
  }

  return {
    title,
    setTitle,
    description,
    setDescription,
    occurredAt,
    setOccurredAt,
    ...loc,
    contactInfo,
    setContactInfo,
    privateNote,
    setPrivateNote,
    imageDataUrl,
    submitting,
    handleImageChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      processUploadedImage(e, setImageDataUrl, params.onAnnounce),
    handleSubmit,
  };
}
