import { INVENTORY_PATH } from "../guardrail/index.js";
import { writtenPath } from "./guard-append-only.js";
import { warn, type Finding, type GuardContext } from "./guard-verdict.js";

const ENTRY =
  /"rule"\s*:\s*"([a-z0-9-]+)"[^}]*?"mode"\s*:\s*"(audit|enforce)"/g;
const OBJECT = /\{[^{}]*"rule"\s*:\s*"([a-z0-9-]+)"[^{}]*\}/g;
const DENY = /"deny"\s*:\s*\[([^\]]*)\]/;
const MODE = /"mode"\s*:\s*"(audit|enforce)"/g;

const modes = (source: string): Map<string, string> =>
  new Map(
    [...source.matchAll(ENTRY)].map((m) => [m[1] as string, m[2] as string]),
  );

function denies(source: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [object, rule] of source.matchAll(OBJECT)) {
    const list = DENY.exec(object)?.[1];
    if (list !== undefined) {
      found.set(
        rule as string,
        [...list.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1] as string),
      );
    }
  }
  return found;
}

const PERMISSION = /"((?:Bash|Read|Edit|Write)\([^"]*\))"/g;

const permissions = (source: string): string[] =>
  [...source.matchAll(PERMISSION)].map((m) => m[1] as string);

function weakened(previous: string, after: string): string[] {
  const was = denies(previous);
  if (was.size === 0) {
    const kept = permissions(after);
    return permissions(previous).filter((p) => !kept.includes(p));
  }
  const now = denies(after);
  return [...was]
    .filter(([rule, patterns]) => {
      const kept = now.get(rule);
      return kept === undefined || patterns.some((p) => !kept.includes(p));
    })
    .map(([rule]) => rule);
}

const count = (source: string, mode: string): number =>
  [...source.matchAll(MODE)].filter((m) => m[1] === mode).length;

function demoted(previous: string, after: string): string[] {
  const was = modes(previous);
  const named = [...modes(after)]
    .filter(([rule, mode]) => mode === "audit" && was.get(rule) === "enforce")
    .map(([rule]) => rule);
  if (named.length > 0) {
    return named;
  }
  const unnamed = was.size === 0 && modes(after).size === 0;
  return unnamed &&
    count(after, "audit") > count(previous, "audit") &&
    count(previous, "enforce") > count(after, "enforce")
    ? ["a rule"]
    : [];
}

function enforced(previous: string, after: string): string[] {
  const was = modes(previous);
  const named = [...modes(after)]
    .filter(([rule, mode]) => mode === "enforce" && was.get(rule) !== "enforce")
    .map(([rule]) => rule);
  if (named.length > 0) {
    return named;
  }
  const unnamed = was.size === 0 && modes(after).size === 0;
  return unnamed && count(after, "enforce") > count(previous, "enforce")
    ? ["a rule"]
    : [];
}

const ACTIVATE =
  "ask the user to approve the change on the idea's issue, then run `harness guardrail activate`.";

export function checkGuardrailDemotion(
  relative: string,
  previous: string,
  after: string,
): Finding {
  if (relative !== INVENTORY_PATH) {
    return null;
  }
  const rules = demoted(previous, after);
  const weak = weakened(previous, after);
  const raised = enforced(previous, after);
  if (rules.length === 0 && weak.length === 0 && raised.length === 0) {
    return null;
  }
  const problems = [
    ...(rules.length > 0
      ? [`turns ${rules.join(", ")} from enforce to audit by hand`]
      : []),
    ...(weak.length > 0
      ? [
          `removes, narrows or renames deny patterns (${weak.join(", ")}) by hand`,
        ]
      : []),
    ...(raised.length > 0
      ? [`sets ${raised.join(", ")} to enforce by hand`]
      : []),
  ];
  const only = rules.length === 0 && weak.length === 0;
  const advice = only
    ? `A person approves a guardrail's mode (ADR 0080). Instead, leave it in audit, ${ACTIVATE}`
    : `A person approves a guardrail's mode and deny patterns (ADR 0080). Instead, leave them and ask the user to approve the change${raised.length > 0 ? `; to enforce, ${ACTIVATE}` : "."}`;
  return warn(
    "guardrail-demotion",
    `${relative} ${problems.join(" and ")}. ${advice}`,
  );
}

const PROTECTED_TARGET =
  /(^|[/\s>'"=])(\.claude\/(guardrails\.yaml|settings\.json)|\.github\/rulesets\/[^/\s'"]+\.json)$/;

export function checkGuardrailBash(
  name: string,
  args: string[],
  segment: string[],
): Finding {
  const path = writtenPath(name, args, segment, (p) =>
    PROTECTED_TARGET.test(p),
  );
  return path === undefined
    ? null
    : warn(
        "guardrail-demotion",
        `${path.replace(/^.*(?=\.(claude|github)\/)/, "")} is rewritten by a command, whose effect on a rule's mode, deny patterns or ruleset rules cannot be checked. ` +
          "Instead, edit it with the Edit tool so a weakening is checked, and leave demotions to a person (ADR 0080).",
      );
}

export function checkDenyRemovalBash(name: string, args: string[]): Finding {
  const words = [name, ...args];
  const at = words.indexOf("guardrail");
  return words[at + 1] === "deny" && words.includes("--allow-removal")
    ? warn(
        "guardrail-demotion",
        "guardrail deny --allow-removal removes deny patterns from .claude/settings.json. A person approves a guardrail's deny patterns (ADR 0080). " +
          "Instead, run it without --allow-removal, or ask the user to approve the removal first.",
      )
    : null;
}

const SETTINGS_PATH = ".claude/settings.json";

const denyOf = (source: string): string[] | undefined => {
  try {
    const deny = (JSON.parse(source) as { permissions?: { deny?: unknown } })
      .permissions?.deny;
    return Array.isArray(deny) ? (deny as string[]) : [];
  } catch {
    return undefined;
  }
};

export function checkSettingsDenyRemoval(
  relative: string,
  previous: string,
  after: string,
  ctx: GuardContext,
): Finding {
  if (relative !== SETTINGS_PATH) {
    return null;
  }
  const was = denyOf(previous);
  const now = denyOf(after);
  const known = new Set(ctx.denyRules.flatMap((r) => [...r.patterns]));
  const kept = permissions(after);
  const removed =
    was !== undefined && now !== undefined
      ? was.filter((p) => !now.includes(p))
      : permissions(previous).filter((p) => known.has(p) && !kept.includes(p));
  return removed.length === 0
    ? null
    : warn(
        "guardrail-demotion",
        `${relative} removes or narrows the deny patterns ${removed.join(", ")} by hand. The inventory owns the deny list and a person approves removing a pattern (ADR 0080). ` +
          "Instead, leave them, and ask the user to approve the change in the inventory, then run `guardrail deny --write`.",
      );
}
