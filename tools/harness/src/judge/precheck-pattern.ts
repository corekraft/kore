import {
  ACTIVATION,
  NONE,
  parseDeclaration,
  type Declaration,
  type Pattern,
} from "./declaration.js";
import { activationOf, type ActivationSource } from "./activation-run.js";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay, type Hints } from "./hints.js";
import { closedIssues, type PrClosing } from "./none-evidence.js";
import { flagSources, gateTextsOf, type Api } from "./manifest-source.js";
import { appFlagModeGate, featureGatesOf } from "./feature-gates.js";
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
export type { Report } from "./precheck-report.js";
export { parseDeclaration };
const NO_GATES = {
  before: new Map<string, string>(),
  after: new Map<string, string>(),
};
function withAppFlagMode(
  hints: Hints,
  pattern: Pattern,
  overlays: readonly BaseOverlay[],
  mode: Mode | undefined,
): Hints {
  return pattern === "feature-flagged"
    ? { ...hints, ...appFlagModeGate(overlays, mode) }
    : hints;
}
export async function hintsOf(
  pattern: Pattern,
  api: Api,
  repo: string,
  view: PrClosing & {
    baseSha: string;
    body: string;
    headSha: string;
    activation?: ActivationSource;
    appFlagMode?: Mode | undefined;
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
      ? await flagSources(api, repo, view, files, pattern === "feature-flagged")
      : { overlays: [], constants: [], unreadable: [] };
  const gates =
    pattern === "feature-flagged"
      ? {
          ...(await gateTextsOf(api, repo, view.baseSha, view.headSha, files)),
          ...(await featureGatesOf(overlays, api, repo, view, files)),
        }
      : NO_GATES;
  const hints = withAppFlagMode(
    hintsFor(pattern, files, overlays, constants, gates),
    pattern,
    overlays,
    view.appFlagMode,
  );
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
const APP_FLAG_FIX =
  "the refusal is in audit mode, so the verdict stays what main gives; the loop moves judge-app-flag-refusals to enforce through guardrail request and guardrail activate, once the audit window shows no false refusal";
export function withMode(
  hints: Hints,
  mode: Mode | undefined,
  pattern: Pattern,
): Hints {
  return pattern === "feature-flagged"
    ? { ...hints, upstreamMode: mode ?? "audit" }
    : hints;
}

export async function declaredHints(
  declaration: Extract<Declaration, { ok: true }>,
  read: {
    api: Api;
    repo: string;
    view: Parameters<typeof hintsOf>[3];
    files: readonly ChangedFile[];
    mode: Mode | undefined;
    appFlagRefusals?: Mode | undefined;
  },
): Promise<Hints> {
  return withMode(
    await hintsOf(
      declaration.pattern,
      read.api,
      read.repo,
      { ...read.view, appFlagMode: read.appFlagRefusals },
      read.files,
    ),
    read.mode,
    declaration.pattern,
  );
}
export function verdictReport<
  T extends {
    upstreamAudit?:
      | {
          file: string;
          detail: string;
          rule: string;
          gate?: string;
          flags?: string;
        }
      | undefined;
    appFlagAudits?: { item: string; file: string; detail: string }[];
  },
>(
  { upstreamAudit: upstream, appFlagAudits: appFlags = [], ...fields }: T,
  changes: Changes,
) {
  const extra = [
    ...(upstream === undefined
      ? []
      : [
          {
            item: upstream.rule,
            file: upstream.file,
            detail: upstream.detail,
            fix: UPSTREAM_FIX,
            ...(upstream.gate === undefined ? {} : { gate: upstream.gate }),
            ...(upstream.flags === undefined ? {} : { flags: upstream.flags }),
          },
        ]),
    ...appFlags.map((a) => ({ ...a, fix: APP_FLAG_FIX })),
  ];
  return extra.length === 0
    ? { ...fields, ...changes }
    : { ...fields, ...changes, audits: [...(changes.audits ?? []), ...extra] };
}
