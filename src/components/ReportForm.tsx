"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { ItemType } from "@/domain/schemas";
import { compressImageFile } from "@/lib/image-compress";

export interface ReportCreatedPayload {
  item: { id: string; title: string; status: string };
  accessToken: string;
}

const LOCATION_PRESETS = [
  { label: "JRD Tata Library (IISc Bengaluru)", lat: 13.0219, lng: 77.5671 },
  { label: "Prakruthi Cafeteria (IISc Bengaluru)", lat: 13.0176, lng: 77.5655 },
  { label: "CSA Engineering Quad (IISc Bengaluru)", lat: 13.0235, lng: 77.5648 },
] as const;

interface ReportFormProps {
  selectedType: ItemType;
  onTypeChange: (nextType: ItemType) => void;
  onCreated: (payload: ReportCreatedPayload) => void;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}

export function ReportForm({ selectedType, onTypeChange, onCreated, onAnnounce }: ReportFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState("2026-12-10T12:00");
  const [locationName, setLocationName] = useState("JRD Tata Memorial Library, Bengaluru");
  const [lat, setLat] = useState("13.0219");
  const [lng, setLng] = useState("77.5671");
  const [locating, setLocating] = useState(false);
  const [contactInfo, setContactInfo] = useState("");
  const [privateNote, setPrivateNote] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
  }, []);

  async function handleImageChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      setImageDataUrl(null);
      return;
    }
    try {
      const compressed = await compressImageFile(file);
      setImageDataUrl(compressed);
      onAnnounce("Image compressed and attached cleanly.", "info");
    } catch (error) {
      setImageDataUrl(null);
      onAnnounce(error instanceof Error ? error.message : "Could not process image.", "error");
    }
  }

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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const isoOccurred = new Date(occurredAt).toISOString();
      const response = await fetch("/api/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: selectedType,
          title,
          description,
          occurredAt: isoOccurred,
          location: {
            name: locationName,
            lat: Number(lat),
            lng: Number(lng),
          },
          contactInfo,
          privateNote,
          ...(imageDataUrl ? { imageDataUrl } : {}),
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        item?: { id: string; title: string; status: string };
        accessToken?: string;
      };

      if (!response.ok || !data.item || !data.accessToken) {
        throw new Error(data.error ?? "Failed to submit report.");
      }

      onCreated({ item: data.item, accessToken: data.accessToken });
      onAnnounce(
        `Report submitted and agent reached status "${data.item.status}". Case workspace opened.`,
        "success",
      );
      setTitle("");
      setDescription("");
      setPrivateNote("");
      setImageDataUrl(null);
    } catch (error) {
      onAnnounce(error instanceof Error ? error.message : "Submission failed.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="report-heading" className="card">
      <h2 id="report-heading" style={{ marginTop: 0, marginBottom: "0.25rem" }}>
        Report a Lost or Found Item
      </h2>
      <p className="hint" style={{ marginBottom: "1rem" }}>
        Our AI detective analyses your photo and text, checks matches, and starts private
        verification automatically.
      </p>

      <form onSubmit={handleSubmit}>
        <fieldset className="form-section">
          <legend>1. What happened</legend>
          <div className="field">
            <label htmlFor="report-type">Report Type</label>
            <select
              id="report-type"
              value={selectedType}
              onChange={(e) => onTypeChange(e.target.value as ItemType)}
            >
              <option value="lost">Lost Item (I lost this)</option>
              <option value="found">Found Item (I found this)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="report-title">Item Title</label>
            <input
              id="report-title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Matte Black Fjallraven Backpack"
            />
          </div>

          <div className="field">
            <label htmlFor="report-description">Public Description</label>
            <textarea
              id="report-description"
              required
              minLength={10}
              maxLength={1200}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe colour, brand, visible marks, and where it was seen."
            />
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>2. Where &amp; when</legend>
          <div className="field">
            <label htmlFor="report-occurred-at">Date &amp; Time</label>
            <input
              id="report-occurred-at"
              type="datetime-local"
              required
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="report-location">Location Name</label>
            <div className="row-wrap" style={{ marginBottom: "0.45rem" }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleUseMyLocation}
                disabled={locating}
              >
                {locating ? "Locating..." : "Use my location"}
              </button>
              {LOCATION_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              id="report-location"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
            />
          </div>

          <details className="advanced-box">
            <summary>Advanced: Latitude &amp; Longitude coordinates</summary>
            <div className="row-wrap" style={{ marginTop: "0.65rem" }}>
              <div className="field" style={{ flex: 1, minWidth: "120px" }}>
                <label htmlFor="report-lat">Latitude</label>
                <input
                  id="report-lat"
                  type="number"
                  step="any"
                  required
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
              </div>
              <div className="field" style={{ flex: 1, minWidth: "120px" }}>
                <label htmlFor="report-lng">Longitude</label>
                <input
                  id="report-lng"
                  type="number"
                  step="any"
                  required
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </div>
            </div>
          </details>
        </fieldset>

        <fieldset className="form-section">
          <legend>3. Privacy &amp; photo</legend>
          <div className="field">
            <label htmlFor="report-private-note">
              Private Verification Detail (Never shown publicly)
            </label>
            <input
              id="report-private-note"
              type="text"
              maxLength={500}
              value={privateNote}
              onChange={(e) => setPrivateNote(e.target.value)}
              aria-describedby="private-note-hint"
              placeholder="e.g., Receipt or keychain charm inside inner zip pocket"
            />
            <p id="private-note-hint" className="hint">
              Used server-side to verify true ownership before contact details are shared.
            </p>
          </div>

          <div className="field">
            <label htmlFor="report-contact">Contact Email or Phone (Hidden until verified)</label>
            <input
              id="report-contact"
              type="text"
              required
              minLength={5}
              maxLength={160}
              value={contactInfo}
              onChange={(e) => setContactInfo(e.target.value)}
              placeholder="name@example.in"
            />
          </div>

          <div className="field">
            <label htmlFor="report-image">Item Photo (Optional, JPEG/PNG/WebP)</label>
            <input
              id="report-image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageChange}
              aria-describedby="image-upload-hint"
            />
            <p id="image-upload-hint" className="hint">
              Automatically compressed in your browser before upload.
            </p>
            {imageDataUrl ? (
              <div style={{ marginTop: "0.5rem" }}>
                <Image
                  src={imageDataUrl}
                  alt={`Preview of ${title || "uploaded item"}`}
                  width={180}
                  height={135}
                  unoptimized
                  style={{ objectFit: "cover", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                />
              </div>
            ) : null}
          </div>
        </fieldset>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? "Running AI Detective..." : "Submit Report"}
        </button>
      </form>
    </section>
  );
}
