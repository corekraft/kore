export const failureCauses = [
  "no-token",
  "unreachable",
  "refused",
  "unreadable-answer",
  "other",
] as const;

export type FailureCause = (typeof failureCauses)[number];

export class SecretsServerFailure extends Error {
  readonly failureCause: FailureCause;

  constructor(message: string, failureCause: FailureCause = "other") {
    super(message);
    this.failureCause = failureCause;
  }
}

export function failureDetail(error: unknown): string {
  if (error instanceof SecretsServerFailure) {
    return error.message;
  }
  return error instanceof Error ? error.name : "a value that is not an error";
}

export function failureCauseOf(error: unknown): FailureCause {
  return error instanceof SecretsServerFailure ? error.failureCause : "other";
}

const tokenText =
  /\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|hvs\.[\w-]+|(?<![\w./-])[sbr]\.[\w-]{24,})\b/g;

export function openBaoErrorTexts(body: string): string[] {
  try {
    const parsed = JSON.parse(body) as { errors?: unknown };
    return Array.isArray(parsed.errors)
      ? parsed.errors.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function redactStoreErrorText(
  text: string,
  secrets: readonly string[],
): string {
  const cleaned = secrets
    .filter((secret) => secret !== "")
    .reduce(
      (current, secret) => current.split(secret).join("[redacted]"),
      text,
    );
  return cleaned.replace(tokenText, "[redacted]");
}

export function storeErrorDetail(
  body: string,
  secrets: readonly string[],
): string {
  const errors = openBaoErrorTexts(body);
  if (errors.length === 0) {
    return "";
  }
  return ` The store answered: ${redactStoreErrorText(errors.join("; "), secrets)}.`;
}

export async function responseErrorDetail(
  response: Response,
  secrets: readonly string[],
): Promise<string> {
  const body = await response
    .clone()
    .text()
    .catch(() => "");
  return storeErrorDetail(body, secrets);
}
