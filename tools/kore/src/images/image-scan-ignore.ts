export interface ImageScanIgnoreEntry {
  image: string;
  vulnerability: string;
  reason: string;
  expires: string;
}

export interface SplitImageScanIgnore {
  active: ImageScanIgnoreEntry[];
  expired: ImageScanIgnoreEntry[];
}

const calendarDayPattern = /^\d{4}-\d{2}-\d{2}$/;

export function parseImageScanIgnore(text: string): ImageScanIgnoreEntry[] {
  let parsed: { entries?: unknown };
  try {
    parsed = JSON.parse(text) as { entries?: unknown };
  } catch {
    throw new Error(
      "The image scan ignore file is not valid JSON. Write it as JSON-compatible YAML, as infra/catalog/image-scan-ignore.json is.",
    );
  }
  if (!Array.isArray(parsed.entries)) {
    throw new Error(
      'The image scan ignore file must hold an "entries" array. Write {"entries": []} when no finding is accepted.',
    );
  }
  return parsed.entries.map(validateEntry);
}

function validateEntry(value: unknown): ImageScanIgnoreEntry {
  if (typeof value !== "object" || value === null) {
    throw new Error(
      "An ignore entry must be an object with image, vulnerability, reason and expires.",
    );
  }
  const entry = value as Partial<ImageScanIgnoreEntry>;
  const vulnerability =
    typeof entry.vulnerability === "string" ? entry.vulnerability : "";
  if (!vulnerability) {
    throw new Error(
      'An ignore entry has no vulnerability ID. Name it, such as "CVE-2026-0001".',
    );
  }
  const image = typeof entry.image === "string" ? entry.image.trim() : "";
  if (!image) {
    throw new Error(
      `Ignore entry ${vulnerability} has no image. Name the image by name or digest, such as "reference" or "sha256:...".`,
    );
  }
  if (typeof entry.reason !== "string" || !entry.reason.trim()) {
    throw new Error(
      `Ignore entry ${vulnerability} has no reason. Write why the finding is accepted.`,
    );
  }
  const expires = typeof entry.expires === "string" ? entry.expires : "";
  if (!calendarDayPattern.test(expires)) {
    throw new Error(
      `Ignore entry ${vulnerability} has no expiry date. Set "expires" to a date as YYYY-MM-DD.`,
    );
  }
  const parsed = new Date(`${expires}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== expires
  ) {
    throw new Error(
      `Ignore entry ${vulnerability} has an expiry date that is not a calendar day: ${expires}. Use YYYY-MM-DD.`,
    );
  }
  return { image, vulnerability, reason: entry.reason, expires };
}

export function splitByExpiry(
  entries: ImageScanIgnoreEntry[],
  today: string,
): SplitImageScanIgnore {
  return {
    active: entries.filter((entry) => entry.expires >= today),
    expired: entries.filter((entry) => entry.expires < today),
  };
}

export function grypeIgnoreConfig(entries: ImageScanIgnoreEntry[]): string {
  const ignore = entries.map((entry) => ({
    vulnerability: entry.vulnerability,
    reason: entry.reason,
  }));
  return `${JSON.stringify({ ignore }, null, 2)}\n`;
}
