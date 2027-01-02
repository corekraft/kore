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
    `${path}: ${detail}. Only the user accepts a weaker rule.`,
  );

export const unreadable = (path: string): Finding =>
  finding(
    path,
    "unreadable",
    `${path} does not parse to an object on main or on the head. Fix the file so it parses as YAML or JSON, then rerun.`,
  );
