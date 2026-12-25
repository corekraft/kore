import type { Pattern } from "./declaration.js";
import type { FlagChange, Hints } from "./hints.js";
import type { UndeclaredAppFlag } from "./feature-flags.js";

const OPEN_QUESTION =
  "No accepted way exists yet, so ask owner-main. The open question is https://github.com/corekraft/kore/issues/8895";

const listOf = (
  flags: readonly { flag: string; environment: string }[],
): string => flags.map((f) => `${f.flag} in ${f.environment}`).join(", ");

function appFlagMismatch(pattern: Pattern, detail: string): string {
  return `${pattern}, but ${detail}. ${OPEN_QUESTION}`;
}

function productionTurnOnMismatch(
  pattern: Pattern,
  flags: FlagChange[],
): string {
  const environments = [...new Set(flags.map((f) => f.environment))].join(", ");
  return `${pattern}, but the diff turns on ${listOf(flags)}, and ${environments} is a production environment: declare activation. Its activation is a change of its own, with Safety pattern: activation, and the turn-on needs a recorded verification outcome`;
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

export function productionMismatch(
  pattern: Pattern,
  h: Hints,
): string | undefined {
  const unreadable = h["unreadableAppFlagFiles"] as string[] | undefined;
  if (unreadable !== undefined) {
    return appFlagMismatch(
      pattern,
      `the check cannot read the value of a flag in ${unreadable.join(", ")}, an app flag file of a production environment, where each value must be true or false`,
    );
  }
  const production = h["productionTurnOns"] as FlagChange[] | undefined;
  if (production !== undefined && production.length > 0) {
    return productionTurnOnMismatch(pattern, production);
  }
  const appProduction = h["productionAppFlagTurnOns"] as
    FlagChange[] | undefined;
  if (appProduction !== undefined && appProduction.length > 0) {
    const environments = [
      ...new Set(appProduction.map((f) => f.environment)),
    ].join(", ");
    return appFlagMismatch(
      pattern,
      `the diff turns on ${listOf(appProduction)} through an app flag file, and ${environments} is a production environment`,
    );
  }
  return undefined;
}

export function featureFlaggedMismatch(h: Hints): string | undefined {
  if (h["flagPresentAndOff"] === true) {
    return undefined;
  }
  const undeclared = h["undeclaredAppFlags"] as UndeclaredAppFlag[] | undefined;
  return undeclared === undefined || undeclared.length === 0
    ? `feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay${overlayEditSuffix(h)}`
    : undeclaredAppFlagsMismatch(undeclared);
}
