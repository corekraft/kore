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
