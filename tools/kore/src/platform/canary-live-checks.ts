import { canaryRecordErrors } from "../cluster/index.js";

export function imageDigests(references: readonly string[]): string[] {
  return references.map((reference) => {
    const at = reference.indexOf("@");
    if (at === -1) {
      throw new Error(
        `No digest in image reference ${reference}. Pin the image by digest, as name@sha256:<64 hex characters>.`,
      );
    }
    return reference.slice(at + 1);
  });
}

export function servedByLockedDigest(
  references: readonly string[],
  lockDigests: readonly string[],
): boolean {
  const digests = imageDigests(references);
  return (
    digests.length > 0 &&
    digests.every((digest) => lockDigests.includes(digest))
  );
}

export function reportShowsMinute(reportText: string, minute: string): boolean {
  return reportText.includes(minute);
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    return undefined;
  }
}

export function recordOfDay(
  lines: readonly string[],
  day: string,
): string | undefined {
  return lines.find((line) => {
    const record = parseLine(line);
    if (typeof record !== "object" || record === null) {
      return false;
    }
    const minute = (record as { minute?: unknown }).minute;
    return (
      typeof minute === "string" &&
      minute.startsWith(day) &&
      canaryRecordErrors(record).length === 0
    );
  });
}
