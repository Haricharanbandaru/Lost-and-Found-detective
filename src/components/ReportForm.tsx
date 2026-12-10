"use client";

import type { ItemType } from "@/domain/schemas";
import { useReportForm, type ReportCreatedPayload } from "@/hooks/useReportForm";
import type { ReportFieldErrors } from "@/lib/form-validation";
import { FieldErrorText } from "./report/FieldErrorText";
import { ReportLocationFields } from "./report/ReportLocationFields";
import { ReportPrivacyFields } from "./report/ReportPrivacyFields";

export type { ReportCreatedPayload };

interface ReportFormProps {
  selectedType: ItemType;
  onTypeChange: (nextType: ItemType) => void;
  onCreated: (payload: ReportCreatedPayload) => void;
  onAnnounce: (message: string, tone?: "info" | "success" | "error") => void;
}

function ReportBasicsFieldset(props: {
  selectedType: ItemType;
  onTypeChange: (nextType: ItemType) => void;
  title: string;
  onTitleChange: (val: string) => void;
  description: string;
  onDescriptionChange: (val: string) => void;
  fieldErrors: ReportFieldErrors;
}) {
  return (
    <fieldset className="form-section">
      <legend>1. What happened</legend>
      <div className="field">
        <label htmlFor="report-type">Report Type</label>
        <select
          id="report-type"
          value={props.selectedType}
          onChange={(e) => props.onTypeChange(e.target.value as ItemType)}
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
          aria-invalid={Boolean(props.fieldErrors.title)}
          aria-describedby={props.fieldErrors.title ? "report-title-error" : undefined}
          value={props.title}
          onChange={(e) => props.onTitleChange(e.target.value)}
          placeholder="e.g., Matte Black Fjallraven Backpack"
        />
        <FieldErrorText id="report-title-error" message={props.fieldErrors.title} />
      </div>
      <div className="field">
        <label htmlFor="report-description">Public Description</label>
        <textarea
          id="report-description"
          required
          minLength={10}
          maxLength={1200}
          rows={3}
          aria-invalid={Boolean(props.fieldErrors.description)}
          aria-describedby={props.fieldErrors.description ? "report-description-error" : undefined}
          value={props.description}
          onChange={(e) => props.onDescriptionChange(e.target.value)}
          placeholder="Describe colour, brand, visible marks, and where it was seen."
        />
        <FieldErrorText id="report-description-error" message={props.fieldErrors.description} />
      </div>
    </fieldset>
  );
}

export function ReportForm({ selectedType, onTypeChange, onCreated, onAnnounce }: ReportFormProps) {
  const form = useReportForm({ selectedType, onCreated, onAnnounce });

  return (
    <section aria-labelledby="report-heading" className="card">
      <h2 id="report-heading" style={{ marginTop: 0, marginBottom: "0.25rem" }}>
        Report a Lost or Found Item
      </h2>
      <p className="hint" style={{ marginBottom: "1rem" }}>
        Our AI detective analyses your photo and text, checks matches, and starts private
        verification automatically.
      </p>
      <form onSubmit={form.handleSubmit} noValidate>
        <ReportBasicsFieldset
          selectedType={selectedType}
          onTypeChange={onTypeChange}
          title={form.title}
          onTitleChange={form.setTitle}
          description={form.description}
          onDescriptionChange={form.setDescription}
          fieldErrors={form.fieldErrors}
        />
        <ReportLocationFields
          occurredAt={form.occurredAt}
          onOccurredAtChange={form.setOccurredAt}
          locationName={form.locationName}
          onLocationNameChange={form.setLocationName}
          lat={form.lat}
          onLatChange={form.setLat}
          lng={form.lng}
          onLngChange={form.setLng}
          locating={form.locating}
          onUseMyLocation={form.handleUseMyLocation}
          onApplyPreset={form.applyPreset}
          fieldErrors={form.fieldErrors}
        />
        <ReportPrivacyFields
          title={form.title}
          privateNote={form.privateNote}
          onPrivateNoteChange={form.setPrivateNote}
          contactInfo={form.contactInfo}
          onContactInfoChange={form.setContactInfo}
          imageDataUrl={form.imageDataUrl}
          onImageChange={form.handleImageChange}
          contactError={form.fieldErrors.contactInfo}
        />
        <button type="submit" className="btn btn-primary" disabled={form.submitting}>
          {form.submitting ? "Running AI Detective..." : "Submit Report"}
        </button>
      </form>
    </section>
  );
}
