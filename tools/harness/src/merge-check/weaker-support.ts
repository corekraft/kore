import { YAMLParseError } from "yaml";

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
): Node | string => {
  try {
    const value = read(text);
    return isNode(value) ? value : "it does not parse to an object";
  } catch (error) {
    if (error instanceof YAMLParseError) {
      return error.message;
    }
    throw error;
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

export const unreadable = (
  path: string,
  side: "main" | "head",
  problem: string,
): Finding =>
  finding(
    path,
    "unreadable",
    side === "main"
      ? `${path} on main is unreadable (${problem}), so the check cannot compare with it and the change waits for the owner.`
      : `${path} on the head is unreadable (${problem}). Fix the file so it parses as YAML, then rerun.`,
  );
