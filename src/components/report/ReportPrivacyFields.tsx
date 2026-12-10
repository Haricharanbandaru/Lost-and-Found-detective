"use client";

import Image from "next/image";
import { FieldErrorText } from "./FieldErrorText";

interface ReportPrivacyFieldsProps {
  title: string;
  privateNote: string;
  onPrivateNoteChange: (val: string) => void;
  contactInfo: string;
  onContactInfoChange: (val: string) => void;
  imageDataUrl: string | null;
  onImageChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  contactError?: string;
}

function ImageUploadField({
  title,
  imageDataUrl,
  onImageChange,
}: {
  title: string;
  imageDataUrl: string | null;
  onImageChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="field">
      <label htmlFor="report-image">Item Photo (Optional, JPEG/PNG/WebP)</label>
      <input
        id="report-image"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={onImageChange}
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
  );
}

export function ReportPrivacyFields(props: ReportPrivacyFieldsProps) {
  return (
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
          value={props.privateNote}
          onChange={(e) => props.onPrivateNoteChange(e.target.value)}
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
          aria-invalid={Boolean(props.contactError)}
          aria-describedby={props.contactError ? "report-contact-error" : undefined}
          value={props.contactInfo}
          onChange={(e) => props.onContactInfoChange(e.target.value)}
          placeholder="name@example.in"
        />
        <FieldErrorText id="report-contact-error" message={props.contactError} />
      </div>
      <ImageUploadField
        title={props.title}
        imageDataUrl={props.imageDataUrl}
        onImageChange={props.onImageChange}
      />
    </fieldset>
  );
}
