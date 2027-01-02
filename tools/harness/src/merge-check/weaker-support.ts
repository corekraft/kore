export type Node = Record<string, unknown>;

export type FindingKind =
  "weaker-rule" | "new-right" | "new-secret" | "unreadable";

export interface Finding {
  path: string;
  kind: FindingKind;
  reason: string;
}

export const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const readAs = (
  read: (text: string) => unknown,
  text: string,
): Node | undefined => {
  try {
    const value = read(text);
    return isNode(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

export const finding = (
  path: string,
  kind: FindingKind,
  reason: string,
): Finding => ({ path, kind, reason });

export const weakerFinding = (path: string, detail: string): Finding =>
  finding(
    path,
    "weaker-rule",
    `${path}: ${detail}. Only the owner accepts a weaker rule.`,
  );

export const unreadable = (path: string, side: "main" | "head"): Finding =>
  finding(
    path,
    "unreadable",
    side === "main"
      ? `${path} on main does not parse to an object, so the check cannot compare with it and the change waits for the owner.`
      : `${path} on the head does not parse to an object. Fix the file so it parses as YAML, then rerun.`,
  );
