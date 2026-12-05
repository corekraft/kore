export class GraphReadError extends Error {}

export const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

export const unreadable = (what: string) =>
  new GraphReadError(
    `gh returned an unreadable answer for ${what}; rerun the command.`,
  );
