export const TERMINAL_STATUSES = [
  "idle",
  "working",
  "done",
  "blocked",
  "error",
  "finished",
  "unreported",
] as const;
export type TerminalStatus = (typeof TERMINAL_STATUSES)[number];

export interface TerminalOrigin {
  status: TerminalStatus;
  turn: number;
}

export const TERMINAL_RULES = [
  {
    field: "status",
    check: (v: unknown) => TERMINAL_STATUSES.some((status) => status === v),
    hint: `must be one of ${TERMINAL_STATUSES.join(", ")}`,
  },
  {
    field: "turn",
    check: (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0,
    hint: "must be a whole number, 0 or more",
  },
] as const;
