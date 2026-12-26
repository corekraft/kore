import { modeOf, type Inventory, type Mode } from "../guardrail/index.js";
import type { AuditFinding, Check, ItemVerdict } from "./checks.js";
import { JudgeError } from "./errors.js";
import type { Report } from "./precheck.js";

export const ITEMS = [
  "ci",
  "scan",
  "coverage",
  "principles-review",
  "expand-step",
  "pattern-match",
  "production-turn-on",
  "proof-run",
  "activation-entry",
  "guardrail-activation",
  "evidence",
  "charter-review",
  "live-run",
  "merged-result",
  "service-flag-key",
] as const;
export type Item = (typeof ITEMS)[number];

export type ItemModes = Readonly<Record<Item, Mode>>;

export const ruleOf = (item: Item): string => `judge-${item}`;

export type Findings = Readonly<
  {
    [
      I in Exclude<
        Item,
        | "scan"
        | "expand-step"
        | "production-turn-on"
        | "proof-run"
        | "activation-entry"
        | "guardrail-activation"
        | "evidence"
        | "charter-review"
        | "live-run"
        | "merged-result"
        | "service-flag-key"
      >
    ]: Check;
  } & {
    scan?: Check;
    "expand-step"?: Check;
    "production-turn-on"?: Check;
    "proof-run"?: Check;
    "activation-entry"?: Check;
    "guardrail-activation"?: Check;
    evidence?: Check;
    "charter-review"?: Check;
    "live-run"?: Check;
    "merged-result"?: Check;
    "service-flag-key"?: Check;
  }
>;

export interface Checklist {
  ok: boolean;
  items: ItemVerdict[];
  audited: ItemVerdict[];
}

export function evaluateChecklist(
  findings: Findings,
  modes: ItemModes,
): Checklist {
  const items = ITEMS.flatMap((item): ItemVerdict[] => {
    const found = findings[item];
    return found === undefined
      ? []
      : [
          {
            item,
            rule: ruleOf(item),
            mode: modes[item],
            result: found.result,
            ...(found.detail === undefined ? {} : { detail: found.detail }),
          },
        ];
  });
  const failing = items.filter((i) => i.result !== "pass");
  return {
    ok: !failing.some((i) => i.mode === "enforce"),
    items,
    audited: failing.filter((i) => i.mode === "audit"),
  };
}

const AUDIT_WHEN_UNLISTED: readonly Item[] = [
  "production-turn-on",
  "proof-run",
  "activation-entry",
  "evidence",
  "charter-review",
  "live-run",
  "merged-result",
  "service-flag-key",
];

const listed = (inventory: Inventory, item: Item): boolean =>
  inventory.guardrails.some((g) => g.rule === ruleOf(item));

export function modesFrom(inventory: Inventory): ItemModes {
  return Object.fromEntries(
    ITEMS.map((item) => {
      const mode =
        AUDIT_WHEN_UNLISTED.includes(item) && !listed(inventory, item)
          ? "audit"
          : modeOf(inventory, ruleOf(item));
      if (mode !== "audit" && mode !== "enforce") {
        throw new JudgeError(
          `${ruleOf(item)} has the mode "${String(mode)}" in .claude/guardrails.yaml. Set it to audit or enforce, then rerun.`,
        );
      }
      return [item, mode];
    }),
  ) as ItemModes;
}

function activationCheck(
  changes: readonly string[],
  activated: ReadonlySet<string>,
): Check {
  const missing = changes.filter((change) => !activated.has(change));
  return missing.length === 0
    ? { result: "pass" }
    : {
        result: "fail",
        detail: `${missing.join(", ")} has no guardrail.activated event; run \`harness guardrail request\` and \`harness guardrail activate\`, or land it in audit`,
      };
}

function evidenceCheck(findings: readonly AuditFinding[]): Check {
  return findings.length === 0
    ? { result: "pass" }
    : {
        result: "fail",
        detail: findings.map((f) => `${f.item}: ${f.detail}`).join("; "),
      };
}

function activationAuditOf(
  report: Report,
  key: "runAudits" | "entryAudits",
): Check | undefined {
  const audits = (
    report.hints?.["activation"] as
      Partial<Record<"runAudits" | "entryAudits", string[]>> | undefined
  )?.[key];
  return audits === undefined
    ? undefined
    : { result: "fail", detail: audits.join("; ") };
}

export function applyChecklist(
  report: Report,
  modes: ItemModes,
  activated: ReadonlySet<string> = new Set(),
): Report {
  const { checks } = report;
  if (checks === undefined) {
    return report;
  }
  const proofRun = activationAuditOf(report, "runAudits");
  const entryRun = activationAuditOf(report, "entryAudits");
  const checklist = evaluateChecklist(
    {
      ci: checks.ci,
      ...(checks.scan === undefined ? {} : { scan: checks.scan }),
      coverage: checks.coverage,
      "principles-review": checks.principlesReview,
      ...(checks.expandStep === undefined
        ? {}
        : { "expand-step": checks.expandStep }),
      "pattern-match":
        report.patternMatches === true
          ? { result: "pass" }
          : { result: "fail", detail: report.patternMismatch ?? "" },
      ...(report.hints?.["productionTurnOn"] === undefined
        ? {}
        : {
            "production-turn-on": report.hints["productionTurnOn"] as Check,
          }),
      ...(proofRun === undefined ? {} : { "proof-run": proofRun }),
      ...(entryRun === undefined ? {} : { "activation-entry": entryRun }),
      ...(report.guardrailChanges === undefined
        ? {}
        : {
            "guardrail-activation": activationCheck(
              report.guardrailChanges,
              activated,
            ),
          }),
      ...(report.evidence === undefined
        ? {}
        : { evidence: evidenceCheck(report.evidence) }),
      ...(report.charter === undefined
        ? {}
        : { "charter-review": report.charter }),
      ...(report.liveRun === undefined ? {} : { "live-run": report.liveRun }),
      ...(checks.mergedResult === undefined
        ? {}
        : { "merged-result": checks.mergedResult }),
      ...(checks.serviceFlagKey === undefined
        ? {}
        : { "service-flag-key": checks.serviceFlagKey }),
    },
    modes,
  );
  return {
    ...report,
    ok: checklist.ok,
    checklist: checklist.items,
    audited: checklist.audited,
  };
}
