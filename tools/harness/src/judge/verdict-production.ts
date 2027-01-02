import type { FlagChange, Hints } from "./hints.js";
import type { UndeclaredAppFlag } from "./feature-flags.js";
import { APP_FLAG_RULE } from "./feature-gates.js";

export interface AppFlagAudit {
  item: string;
  file: string;
  detail: string;
}

interface Refusal {
  flag: string;
  environment: string;
  reason: string;
  form: string;
  file: string;
}

const refusalsOf = (h: Hints): Refusal[] =>
  (h["appFlagRefusals"] as Refusal[] | undefined) ?? [];

const refusalText = (r: Refusal): string =>
  `${r.flag} in ${r.environment} is refused: ${r.reason}`;

const isEnforced = (h: Hints): boolean => h["appFlagMode"] === "enforce";

export function appFlagAudits(h: Hints): AppFlagAudit[] {
  return isEnforced(h)
    ? []
    : refusalsOf(h).map((r) => ({
        item: `${APP_FLAG_RULE}/${r.form.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
        file: r.file,
        detail: refusalText(r),
      }));
}

export function withAppFlagRefusals(
  main: string | undefined,
  h: Hints,
): string | undefined {
  if (!isEnforced(h) || refusalsOf(h).length === 0) {
    return main;
  }
  const refused = refusalsOf(h).map(refusalText).join("; ");
  return main === undefined
    ? `feature-flagged, but ${refused}`
    : `${main}; also ${refused}`;
}

export const enforcedAppFlagRefusal = (h: Hints): boolean =>
  isEnforced(h) && refusalsOf(h).length > 0;

const OPEN_QUESTION =
  "No accepted way exists yet, so ask owner-main. The open question is https://github.com/corekraft/kore/issues/8895";

const listOf = (
  flags: readonly { flag: string; environment: string }[],
): string => flags.map((f) => `${f.flag} in ${f.environment}`).join(", ");

function appFlagMismatch(detail: string): string {
  return `feature-flagged, but ${detail}. ${OPEN_QUESTION}`;
}

function productionTurnOnMismatch(flags: FlagChange[]): string {
  const environments = [...new Set(flags.map((f) => f.environment))].join(", ");
  return `feature-flagged, but the diff turns on ${listOf(flags)}, and ${environments} is a production environment: declare activation. Its activation is a change of its own, with Safety pattern: activation, and the turn-on needs a recorded verification outcome`;
}

function undeclaredAppFlagsMismatch(flags: UndeclaredAppFlag[]): string {
  const files = [...new Set(flags.map((f) => f.file))].join(", ");
  const pronoun = flags.length === 1 ? "it" : "them";
  return `feature-flagged, but the diff turns on ${listOf(flags)}, and no file declares ${pronoun}. The tool looked in ${files}. Declare each flag in that file with the value off in one change, then turn it on in a later change with its activation entry`;
}

function overlayEditSuffix(hints: Hints): string {
  const refusal = hints["overlayEditRefusal"];
  return typeof refusal === "string"
    ? `; the overlay edit it cannot accept: ${refusal}`
    : "";
}

export function featureFlaggedMismatch(h: Hints): string | undefined {
  const unreadable = h["unreadableAppFlagFiles"] as string[] | undefined;
  if (unreadable !== undefined) {
    return appFlagMismatch(
      `the check cannot read the value of a flag in ${unreadable.join(", ")}, an app flag file of a production environment, where each value must be true or false`,
    );
  }
  if (h["flagPresentAndOff"] === true) {
    return undefined;
  }
  const appRefusals = h["appDeclaredRefusals"] as string[] | undefined;
  if (appRefusals !== undefined && appRefusals.length > 0) {
    return `feature-flagged, but ${appRefusals.join("; ")}`;
  }
  const production = h["productionTurnOns"] as FlagChange[] | undefined;
  if (production !== undefined && production.length > 0) {
    return productionTurnOnMismatch(production);
  }
  const appProduction = h["productionAppFlagTurnOns"] as
    FlagChange[] | undefined;
  if (appProduction !== undefined && appProduction.length > 0) {
    const environments = [
      ...new Set(appProduction.map((f) => f.environment)),
    ].join(", ");
    return appFlagMismatch(
      `the diff turns on ${listOf(appProduction)} through an app flag file, and ${environments} is a production environment`,
    );
  }
  const undeclared = h["undeclaredAppFlags"] as UndeclaredAppFlag[] | undefined;
  return undeclared === undefined || undeclared.length === 0
    ? `feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay${overlayEditSuffix(h)}`
    : undeclaredAppFlagsMismatch(undeclared);
}
