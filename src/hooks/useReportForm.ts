"use client";

import { useEffect, useState } from "react";
import { MATCHING_CONFIG } from "@/config/matching";
import type { ItemType } from "@/domain/schemas";
import {
  focusFirstInvalidReportField,
  validateReportFields,
  type ReportFieldErrors,
  type ReportFieldKey,
} from "@/lib/form-validation";
import {
  processUploadedImageFile,
  submitAndResetReport,
  type ReportCreatedPayload,
} from "@/lib/report-submit";

export type { ReportCreatedPayload };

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
  clearFieldError: (key: ReportFieldKey) => void,
) {
  const [locationName, setLocationName] = useState<string>(MATCHING_CONFIG.defaults.locationName);
  const [lat, setLat] = useState(String(MATCHING_CONFIG.defaults.lat));
  const [lng, setLng] = useState(String(MATCHING_CONFIG.defaults.lng));
  const [locating, setLocating] = useState(false);

  function applyPreset(preset: (typeof LOCATION_PRESETS)[number]) {
    setLocationName(preset.label);
    setLat(String(preset.lat));
    setLng(String(preset.lng));
    clearFieldError("locationName");
    clearFieldError("lat");
    clearFieldError("lng");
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
        clearFieldError("lat");
        clearFieldError("lng");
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

function useReportTextState(clearErr: (k: ReportFieldKey) => void) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState("2026-12-10T12:00");
  const [contactInfo, setContactInfo] = useState("");
  const [privateNote, setPrivateNote] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const bind = (k: ReportFieldKey, setFn: (v: string) => void) => (v: string) => {
    clearErr(k);
    setFn(v);
  };
  useLocalOccurredAtDefault(setOccurredAt);

  return {
    title,
    setTitle: bind("title", setTitle),
    description,
    setDescription: bind("description", setDescription),
    occurredAt,
    setOccurredAt: bind("occurredAt", setOccurredAt),
    contactInfo,
    setContactInfo: bind("contactInfo", setContactInfo),
    privateNote,
    setPrivateNote,
    imageDataUrl,
    setImageDataUrl,
    resetText: () => {
      setTitle("");
      setDescription("");
      setPrivateNote("");
      setImageDataUrl(null);
    },
  };
}

function submitValidatedReport(args: {
  selectedType: ItemType;
  text: ReturnType<typeof useReportTextState>;
  loc: ReturnType<typeof useReportLocationState>;
  setFieldErrors: (errs: ReportFieldErrors) => void;
  setSubmitting: (val: boolean) => void;
  onCreated: (payload: ReportCreatedPayload) => void;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}) {
  const { text, loc } = args;
  const errs = validateReportFields({
    title: text.title,
    description: text.description,
    occurredAt: text.occurredAt,
    locationName: loc.locationName,
    lat: loc.lat,
    lng: loc.lng,
    contactInfo: text.contactInfo,
  });
  if (Object.keys(errs).length > 0) {
    args.setFieldErrors(errs);
    args.onAnnounce("Please correct the highlighted report fields.", "error");
    void Promise.resolve().then(() => focusFirstInvalidReportField(errs));
    return;
  }
  void submitAndResetReport({
    payload: {
      type: args.selectedType,
      title: text.title,
      description: text.description,
      occurredAt: new Date(text.occurredAt).toISOString(),
      location: { name: loc.locationName, lat: Number(loc.lat), lng: Number(loc.lng) },
      contactInfo: text.contactInfo,
      privateNote: text.privateNote,
      ...(text.imageDataUrl ? { imageDataUrl: text.imageDataUrl } : {}),
    },
    setSubmitting: args.setSubmitting,
    setFieldErrors: args.setFieldErrors,
    onCreated: args.onCreated,
    onAnnounce: args.onAnnounce,
    resetFormFields: text.resetText,
  });
}

export function useReportForm(params: {
  selectedType: ItemType;
  onCreated: (payload: ReportCreatedPayload) => void;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}) {
  const [fieldErrors, setFieldErrors] = useState<ReportFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const clearErr = (k: ReportFieldKey) =>
    setFieldErrors((p) => (p[k] ? { ...p, [k]: undefined } : p));

  const text = useReportTextState(clearErr);
  const loc = useReportLocationState(params.onAnnounce, clearErr);

  return {
    ...text,
    ...loc,
    setLocationName: (v: string) => {
      clearErr("locationName");
      loc.setLocationName(v);
    },
    setLat: (v: string) => {
      clearErr("lat");
      loc.setLat(v);
    },
    setLng: (v: string) => {
      clearErr("lng");
      loc.setLng(v);
    },
    fieldErrors,
    submitting,
    handleImageChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      processUploadedImageFile(e, text.setImageDataUrl, params.onAnnounce),
    handleSubmit: (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      submitValidatedReport({
        selectedType: params.selectedType,
        text,
        loc,
        setFieldErrors,
        setSubmitting,
        onCreated: params.onCreated,
        onAnnounce: params.onAnnounce,
      });
    },
  };
}
