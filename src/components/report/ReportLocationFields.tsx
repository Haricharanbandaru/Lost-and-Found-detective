"use client";

import { LOCATION_PRESETS } from "@/hooks/useReportForm";
import type { ReportFieldErrors } from "@/lib/form-validation";
import { FieldErrorText } from "./FieldErrorText";

interface ReportLocationFieldsProps {
  occurredAt: string;
  onOccurredAtChange: (val: string) => void;
  locationName: string;
  onLocationNameChange: (val: string) => void;
  lat: string;
  onLatChange: (val: string) => void;
  lng: string;
  onLngChange: (val: string) => void;
  locating: boolean;
  onUseMyLocation: () => void;
  onApplyPreset: (preset: (typeof LOCATION_PRESETS)[number]) => void;
  fieldErrors: ReportFieldErrors;
}

function CoordinateFields({
  lat,
  onLatChange,
  lng,
  onLngChange,
  latError,
  lngError,
}: {
  lat: string;
  onLatChange: (val: string) => void;
  lng: string;
  onLngChange: (val: string) => void;
  latError?: string;
  lngError?: string;
}) {
  return (
    <details className="advanced-box" open={Boolean(latError || lngError)}>
      <summary>Advanced: Latitude &amp; Longitude coordinates</summary>
      <div className="row-wrap" style={{ marginTop: "0.65rem" }}>
        <div className="field" style={{ flex: 1, minWidth: "120px" }}>
          <label htmlFor="report-lat">Latitude</label>
          <input
            id="report-lat"
            type="number"
            step="any"
            required
            aria-invalid={Boolean(latError)}
            aria-describedby={latError ? "report-lat-error" : undefined}
            value={lat}
            onChange={(e) => onLatChange(e.target.value)}
          />
          <FieldErrorText id="report-lat-error" message={latError} />
        </div>
        <div className="field" style={{ flex: 1, minWidth: "120px" }}>
          <label htmlFor="report-lng">Longitude</label>
          <input
            id="report-lng"
            type="number"
            step="any"
            required
            aria-invalid={Boolean(lngError)}
            aria-describedby={lngError ? "report-lng-error" : undefined}
            value={lng}
            onChange={(e) => onLngChange(e.target.value)}
          />
          <FieldErrorText id="report-lng-error" message={lngError} />
        </div>
      </div>
    </details>
  );
}

function LocationActionButtons({
  locating,
  onUseMyLocation,
  onApplyPreset,
}: {
  locating: boolean;
  onUseMyLocation: () => void;
  onApplyPreset: (preset: (typeof LOCATION_PRESETS)[number]) => void;
}) {
  return (
    <div className="row-wrap" style={{ marginBottom: "0.45rem" }}>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={onUseMyLocation}
        disabled={locating}
      >
        {locating ? "Locating..." : "Use my location"}
      </button>
      {LOCATION_PRESETS.map((preset) => (
        <button
          key={preset.label}
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onApplyPreset(preset)}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}

export function ReportLocationFields(props: ReportLocationFieldsProps) {
  return (
    <fieldset className="form-section">
      <legend>2. Where &amp; when</legend>
      <div className="field">
        <label htmlFor="report-occurred-at">Date &amp; Time</label>
        <input
          id="report-occurred-at"
          type="datetime-local"
          required
          aria-invalid={Boolean(props.fieldErrors.occurredAt)}
          aria-describedby={props.fieldErrors.occurredAt ? "report-occurred-at-error" : undefined}
          value={props.occurredAt}
          onChange={(e) => props.onOccurredAtChange(e.target.value)}
        />
        <FieldErrorText id="report-occurred-at-error" message={props.fieldErrors.occurredAt} />
      </div>
      <div className="field">
        <label htmlFor="report-location">Location Name</label>
        <LocationActionButtons
          locating={props.locating}
          onUseMyLocation={props.onUseMyLocation}
          onApplyPreset={props.onApplyPreset}
        />
        <input
          id="report-location"
          type="text"
          required
          minLength={2}
          maxLength={120}
          aria-invalid={Boolean(props.fieldErrors.locationName)}
          aria-describedby={props.fieldErrors.locationName ? "report-location-error" : undefined}
          value={props.locationName}
          onChange={(e) => props.onLocationNameChange(e.target.value)}
        />
        <FieldErrorText id="report-location-error" message={props.fieldErrors.locationName} />
      </div>
      <CoordinateFields
        lat={props.lat}
        onLatChange={props.onLatChange}
        lng={props.lng}
        onLngChange={props.onLngChange}
        latError={props.fieldErrors.lat}
        lngError={props.fieldErrors.lng}
      />
    </fieldset>
  );
}
