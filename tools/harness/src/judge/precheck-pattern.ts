import {
  ACTIVATION,
  NONE,
  parseDeclaration,
  type Declaration,
  type Pattern,
} from "./declaration.js";
import { activationOf, type ActivationSource } from "./activation-run.js";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { closedIssues, type PrClosing } from "./none-evidence.js";
import { flagSources, gateTextsOf, type Api } from "./manifest-source.js";
import { provesAtBase } from "./proof-at-base.js";
export { declarationOf } from "./declaration-gate.js";
export { withManifestSides } from "./manifest-source.js";
export {
  frictionFields,
  frictionOf,
  type Friction,
} from "./declaration-audit.js";
export { releaseEvidence } from "./release-evidence.js";
export type { Api, Declaration, Hints, Pattern };
export { parseDeclaration };
const NO_GATES = {
  before: new Map<string, string>(),
  after: new Map<string, string>(),
};
export async function hintsOf(
  pattern: Pattern,
  api: Api,
  repo: string,
  view: PrClosing & {
    baseSha: string;
    body: string;
    headSha: string;
    activation?: ActivationSource;
  },
  files: readonly ChangedFile[],
): Promise<Hints> {
  if (pattern === ACTIVATION && view.activation !== undefined) {
    const activation = await activationOf(view.activation.context, {
      repo,
      baseSha: view.baseSha,
      headSha: view.headSha,
      body: view.body,
      files,
      api,
      stop: view.activation.stop,
    });
    return { activation };
  }
  const { overlays, constants, unreadable } =
    pattern === "feature-flagged" || pattern === NONE
      ? await flagSources(api, repo, view.baseSha, view.headSha)
      : { overlays: [], constants: [], unreadable: [] };
  const gates =
    pattern === "feature-flagged"
      ? await gateTextsOf(api, repo, view.baseSha, view.headSha, files)
      : NO_GATES;
  const hints = hintsFor(pattern, files, overlays, constants, gates);
  if (pattern !== NONE) {
    return hints;
  }
  return {
    ...hints,
    unreadableFlagSources: unreadable ?? [],
    provenAtBase: provesAtBase(view.body, view.headSha),
    title: view.title,
    closedIssues:
      view.closes === undefined
        ? undefined
        : await closedIssues(api, repo, view.closes),
  };
}
type Mode = "audit" | "enforce";
type Changes = {
  guardrailChanges?: string[];
  audits?: {
    item: string;
    file: string;
    line?: number;
    detail: string;
    fix: string;
  }[];
};
const UPSTREAM_FIX =
  "the gate is in audit mode, so the verdict stays a mismatch; the loop moves the rule to enforce through guardrail request and guardrail activate, once the audit window shows no false positive";
export function withMode(
  hints: Hints,
  mode: Mode | undefined,
  pattern: Pattern,
): Hints {
  return pattern === "feature-flagged"
    ? { ...hints, upstreamMode: mode ?? "audit" }
    : hints;
}
const COMPONENT_FIX =
  "the component gate is in audit mode, so the verdict stays a mismatch; the rule has no enforce path yet";

type Audit = { file: string; detail: string; rule: string } | undefined;

export function verdictReport<
  T extends { upstreamAudit?: Audit; componentAudit?: Audit },
>(
  { upstreamAudit: upstream, componentAudit: component, ...fields }: T,
  changes: Changes,
) {
  const added = [
    ...(upstream === undefined
      ? []
      : [
          {
            item: upstream.rule,
            file: upstream.file,
            detail: upstream.detail,
            fix: UPSTREAM_FIX,
          },
        ]),
    ...(component === undefined
      ? []
      : [
          {
            item: component.rule,
            file: component.file,
            detail: component.detail,
            fix: COMPONENT_FIX,
          },
        ]),
  ];
  return added.length === 0
    ? { ...fields, ...changes }
    : {
        ...fields,
        ...changes,
        audits: [...(changes.audits ?? []), ...added],
      };
}
