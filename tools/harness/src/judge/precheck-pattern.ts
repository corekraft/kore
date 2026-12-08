import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import {
  gateNone,
  NONE,
  parseDeclaration,
  type Declaration,
  type Pattern,
} from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { closedIssues, type PrClosing } from "./none-evidence.js";
import { flagSources, gateTextsOf, type Api } from "./manifest-source.js";
import { patternNoneOn } from "./pattern-none-flag.js";
import { provesAtBase } from "./proof-at-base.js";
export { frictionOf, type Friction } from "./declaration-audit.js";
export { releaseEvidence } from "./release-evidence.js";
export type { Declaration, Hints, Pattern };
export { parseDeclaration };
export async function declarationOf(
  deps: CliDeps,
  body: string,
): Promise<Declaration> {
  const declared = parseDeclaration(body);
  if (!declared.ok || declared.pattern !== NONE) {
    return declared;
  }
  return gateNone(
    declared,
    await patternNoneOn(deps.fs, await bundleMainRoot(deps)),
  );
}
const NO_GATES = {
  before: new Map<string, string>(),
  after: new Map<string, string>(),
};
export async function hintsOf(
  pattern: Pattern,
  api: Api,
  repo: string,
  view: PrClosing & { baseSha: string; body: string; headSha: string },
  files: readonly ChangedFile[],
): Promise<Hints> {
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
export function verdictReport<
  T extends {
    upstreamAudit?: { file: string; detail: string; rule: string } | undefined;
  },
>({ upstreamAudit: upstream, ...fields }: T, changes: Changes) {
  return upstream === undefined
    ? { ...fields, ...changes }
    : {
        ...fields,
        ...changes,
        audits: [
          ...(changes.audits ?? []),
          {
            item: upstream.rule,
            file: upstream.file,
            detail: upstream.detail,
            fix: UPSTREAM_FIX,
          },
        ],
      };
}
