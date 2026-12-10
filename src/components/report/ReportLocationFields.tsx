"use client";

import { LOCATION_PRESETS } from "@/hooks/useReportForm";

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
}

function CoordinateFields({
  lat,
  onLatChange,
  lng,
  onLngChange,
}: {
  lat: string;
  onLatChange: (val: string) => void;
  lng: string;
  onLngChange: (val: string) => void;
}) {
  return (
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
            onChange={(e) => onLatChange(e.target.value)}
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
            onChange={(e) => onLngChange(e.target.value)}
          />
        </div>
      </div>
    </details>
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
          value={props.occurredAt}
          onChange={(e) => props.onOccurredAtChange(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="report-location">Location Name</label>
        <div className="row-wrap" style={{ marginBottom: "0.45rem" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={props.onUseMyLocation}
            disabled={props.locating}
          >
            {props.locating ? "Locating..." : "Use my location"}
          </button>
          {LOCATION_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => props.onApplyPreset(preset)}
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
          value={props.locationName}
          onChange={(e) => props.onLocationNameChange(e.target.value)}
        />
      </div>
      <CoordinateFields
        lat={props.lat}
        onLatChange={props.onLatChange}
        lng={props.lng}
        onLngChange={props.onLngChange}
      />
    </fieldset>
  );
}
