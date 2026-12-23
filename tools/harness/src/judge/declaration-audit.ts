import { checkCapabilityLine } from "../capability/index.js";
import {
  gateActivation,
  gateNone,
  gateStagedRelease,
  NONE,
  parseDeclaration,
} from "./declaration.js";

export type Audit = { ok: true } | { ok: false; reason: string };

export type Friction = "none-declared" | "pattern-false";

export type KnownCapabilities = ReadonlyMap<string, ReadonlySet<string>>;

const SAFETY_LINE = /^Safety pattern:/i;

const SAYS_FALSE =
  /\b(does not hold|do not hold|doesn't hold|is not true|is false|does not fit)\b/i;

const visibleOf = (body: string): string =>
  body.replace(/<!--[\s\S]*?-->/g, "");

export function auditDeclaration(
  body: string,
  noneOn = false,
  activationOn = false,
  stagedReleaseOn = false,
  known?: KnownCapabilities,
): Audit {
  const declaration = gateStagedRelease(
    gateActivation(gateNone(parseDeclaration(body), noneOn), activationOn),
    stagedReleaseOn,
  );
  if (!declaration.ok) {
    return { ok: false, reason: declaration.reason };
  }
  const lines = visibleLinesOf(body);
  const found = lines.findIndex((line) => SAFETY_LINE.test(line));
  if (found < 0 || found !== lines.length - 1) {
    return { ok: false, reason: notLastReason(lines.slice(found + 1)) };
  }
  if (known === undefined) {
    return { ok: true };
  }
  const capability = checkCapabilityLine(visibleOf(body), known);
  return capability.ok ? { ok: true } : { ok: false, reason: capability.error };
}

export type Moved = { ok: true; body: string } | { ok: false; reason: string };

export function movedDeclaration(
  body: string,
  noneOn = false,
  activationOn = false,
  stagedReleaseOn = false,
): Moved {
  const audit = auditDeclaration(body, noneOn, activationOn, stagedReleaseOn);
  if (audit.ok) {
    return { ok: true, body };
  }
  const lines = body.split("\n");
  const at = maskedLinesOf(body).flatMap((line, index) =>
    SAFETY_LINE.test(line) ? [index] : [],
  );
  const [only] = at;
  if (at.length !== 1 || only === undefined) {
    return { ok: false, reason: audit.reason };
  }
  const line = lines[only] ?? "";
  if (/<!--|-->/.test(line)) {
    return {
      ok: false,
      reason:
        "The `Safety pattern:` line shares its line with an HTML comment marker, so moving it could hide other lines in a comment. Move the line by hand, to the end of the PR body.",
    };
  }
  const rest = lines.filter((_, index) => index !== only).join("\n");
  const moved = `${rest.replace(/\s+$/, "")}\n${line}\n`;
  const after = auditDeclaration(moved, noneOn, activationOn, stagedReleaseOn);
  return after.ok
    ? { ok: true, body: moved }
    : { ok: false, reason: after.reason };
}

function maskedLinesOf(body: string): string[] {
  return body
    .replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, " "))
    .split("\n")
    .map((line) => line.trim());
}

function visibleLinesOf(body: string): string[] {
  return visibleOf(body)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function notLastReason(following: string[]): string {
  const named = following.map((line) => `\`${line}\``).join(", ");
  return `The \`Safety pattern:\` line is present but not the last line of the PR body. Lines follow it: ${named}. Move the line to the end, below them, or print the body with the line moved: \`harness judge declaration --move < body.md\` for a body on stdin, or \`harness judge declaration <pr> --repo <owner/name> --move\` for a PR.`;
}

export function frictionOf(body: string): Friction[] {
  const declaration = parseDeclaration(body);
  const declaredNone = declaration.ok && declaration.pattern === NONE;
  return [
    ...(declaredNone ? (["none-declared"] as const) : []),
    ...(SAYS_FALSE.test(visibleOf(body)) ? (["pattern-false"] as const) : []),
  ];
}

export const frictionFields = (body: string) => {
  const friction = frictionOf(body);
  return friction.length === 0 ? {} : { friction };
};
