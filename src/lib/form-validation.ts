export type ReportFieldKey =
  "title" | "description" | "occurredAt" | "locationName" | "lat" | "lng" | "contactInfo";

export type ReportFieldErrors = Partial<Record<ReportFieldKey, string>>;

export const REPORT_FIELD_IDS: Record<ReportFieldKey, string> = {
  title: "report-title",
  description: "report-description",
  occurredAt: "report-occurred-at",
  locationName: "report-location",
  lat: "report-lat",
  lng: "report-lng",
  contactInfo: "report-contact",
};

const FIELD_ORDER: ReportFieldKey[] = [
  "title",
  "description",
  "occurredAt",
  "locationName",
  "lat",
  "lng",
  "contactInfo",
];

const API_PATH_TO_FIELD: Record<string, ReportFieldKey> = {
  title: "title",
  description: "description",
  occurredAt: "occurredAt",
  "location.name": "locationName",
  "location.lat": "lat",
  "location.lng": "lng",
  contactInfo: "contactInfo",
};

function isFiniteInRange(raw: string, min: number, max: number): boolean {
  if (!raw.trim()) {
    return false;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value >= min && value <= max;
}

function validateCoreText(values: {
  title: string;
  description: string;
  contactInfo: string;
  locationName: string;
}): ReportFieldErrors {
  const errors: ReportFieldErrors = {};
  if (values.title.trim().length < 3 || values.title.trim().length > 120) {
    errors.title = "Enter an item title between 3 and 120 characters.";
  }
  if (values.description.trim().length < 10 || values.description.trim().length > 1200) {
    errors.description = "Provide a public description between 10 and 1200 characters.";
  }
  if (values.locationName.trim().length < 2 || values.locationName.trim().length > 120) {
    errors.locationName = "Enter a location name of at least 2 characters.";
  }
  if (values.contactInfo.trim().length < 5 || values.contactInfo.trim().length > 160) {
    errors.contactInfo = "Enter a contact email or phone number (at least 5 characters).";
  }
  return errors;
}

export function validateReportFields(values: {
  title: string;
  description: string;
  occurredAt: string;
  locationName: string;
  lat: string;
  lng: string;
  contactInfo: string;
}): ReportFieldErrors {
  const errors = validateCoreText(values);
  if (!values.occurredAt || Number.isNaN(new Date(values.occurredAt).getTime())) {
    errors.occurredAt = "Choose a valid date and time.";
  }
  if (!isFiniteInRange(values.lat, -90, 90)) {
    errors.lat = "Latitude must be between -90 and 90.";
  }
  if (!isFiniteInRange(values.lng, -180, 180)) {
    errors.lng = "Longitude must be between -180 and 180.";
  }
  return errors;
}

export function mapApiIssuesToFieldErrors(
  issues: Array<{ path?: string; message?: string }> | undefined,
): ReportFieldErrors {
  const mapped: ReportFieldErrors = {};
  for (const issue of issues ?? []) {
    const fieldKey = issue.path ? API_PATH_TO_FIELD[issue.path] : undefined;
    if (fieldKey) {
      mapped[fieldKey] = issue.message ?? "Invalid value.";
    }
  }
  return mapped;
}

export function focusFirstInvalidReportField(errors: ReportFieldErrors): void {
  const firstKey = FIELD_ORDER.find((key) => Boolean(errors[key]));
  if (!firstKey || typeof document === "undefined") {
    return;
  }
  const el = document.getElementById(REPORT_FIELD_IDS[firstKey]);
  if (el instanceof HTMLElement) {
    el.focus();
  }
}
