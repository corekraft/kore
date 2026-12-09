import {
  gateActivation,
  gateNone,
  NONE,
  parseDeclaration,
} from "./declaration.js";

export type Audit = { ok: true } | { ok: false; reason: string };

export type Friction = "none-declared" | "pattern-false";

const SAYS_FALSE =
  /\b(does not hold|do not hold|doesn't hold|is not true|is false|does not fit)\b/i;

const visibleOf = (body: string): string =>
  body.replace(/<!--[\s\S]*?-->/g, "");

export function auditDeclaration(
  body: string,
  noneOn = false,
  activationOn = false,
): Audit {
  const declaration = gateActivation(
    gateNone(parseDeclaration(body), noneOn),
    activationOn,
  );
  if (!declaration.ok) {
    return { ok: false, reason: declaration.reason };
  }
  const last = visibleOf(body)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .at(-1);
  return last !== undefined && /^Safety pattern:/i.test(last)
    ? { ok: true }
    : {
        ok: false,
        reason:
          "The `Safety pattern:` line must be the last line of the PR body. Move it to the end.",
      };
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
