export class SecretsServerFailure extends Error {}

export function failureDetail(error: unknown): string {
  if (error instanceof SecretsServerFailure) {
    return error.message;
  }
  return error instanceof Error ? error.name : "a value that is not an error";
}
