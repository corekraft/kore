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
import type { Api } from "./manifest-source.js";
import {
  productionRead,
  productionTurnOnOf,
  withAppFlagMode,
} from "./production-read.js";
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
  const read = await productionRead(pattern, api, repo, view, files);
  const turnOn = productionTurnOnOf(
    pattern,
    files,
    read.overlays,
    read.failures,
  );
  const hints = withAppFlagMode(
    pattern === "feature-flagged" || pattern === NONE
      ? hintsFor(pattern, files, read.overlays, read.constants, read.gates)
      : hintsFor(pattern, files, [], [], read.gates),
    pattern,
    read.overlays,
    view.appFlagMode,
  );
  const checked: Hints =
    turnOn === undefined ? hints : { ...hints, productionTurnOn: turnOn };
  if (pattern !== NONE) {
    return checked;
  }
  return {
    ...checked,
    unreadableFlagSources: read.unreadable ?? [],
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
