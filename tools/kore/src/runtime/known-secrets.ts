import { redactionMarker } from "./runner.js";

const active = new Map<string, number>();

export async function withKnownSecrets<T>(
  secrets: readonly string[],
  operation: () => Promise<T>,
): Promise<T> {
  const values = secrets.filter((secret) => secret !== "");
  for (const value of values) {
    active.set(value, (active.get(value) ?? 0) + 1);
  }
  try {
    return await operation();
  } finally {
    for (const value of values) {
      const holders = (active.get(value) ?? 1) - 1;
      if (holders > 0) {
        active.set(value, holders);
      } else {
        active.delete(value);
      }
    }
  }
}

export function redactKnownSecrets(text: string): string {
  let redacted = text;
  for (const secret of active.keys()) {
    const escaped = JSON.stringify(secret).slice(1, -1);
    redacted = redacted
      .replaceAll(secret, redactionMarker)
      .replaceAll(escaped, redactionMarker);
  }
  return redacted;
}
