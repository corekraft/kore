import { JudgeError, NONE, PATTERNS, STAGED_RELEASE } from "../judge/index.js";
import { proseOf } from "./pr-open-prose.js";

const CANDIDATE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const CODE_SPAN = /`([^`\n]+)`/g;
const NOT_FLAGS: readonly string[] = [...PATTERNS, NONE, STAGED_RELEASE];

export function flagNamesOf(body: string): string[] {
  const names: string[] = [];
  for (const line of proseOf(body)) {
    for (const match of line.matchAll(CODE_SPAN)) {
      const name = (match[1] ?? "").trim();
      if (
        CANDIDATE.test(name) &&
        !NOT_FLAGS.includes(name) &&
        !names.includes(name)
      ) {
        names.push(name);
      }
    }
  }
  return names;
}

export function featureNamesOf(path: string, text: string): string[] {
  const overlay = parse(path, text);
  const features = overlay["features"];
  return typeof features === "object" && features !== null
    ? Object.keys(features)
    : [];
}

function parse(path: string, text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {}
  throw new JudgeError(
    `${path} is not a JSON object; environment overlays stay JSON-compatible YAML. Fix the syntax, then rerun \`harness pr open\`.`,
  );
}
