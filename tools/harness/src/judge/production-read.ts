import { NONE, type Pattern } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import {
  flagChanges,
  hintsFor,
  type BaseOverlay,
  type FlagChange,
  type Hints,
} from "./hints.js";
import { appFlagChanges, unreadableAppFlagFiles } from "./feature-flags.js";
import {
  baseOverlays,
  flagSources,
  gateTextsOf,
  OVERLAY,
  type Api,
  type FlagSources,
} from "./manifest-source.js";
import { APP_FLAG_FILE } from "./overlay-features.js";
import { appDeclaredGatesOf } from "./app-declared-read.js";
import {
  appFlagModeGate,
  featureGatesOf,
  type AppFlagRefusalMode,
} from "./feature-gates.js";

type Gates = Parameters<typeof hintsFor>[4];
type View = { baseSha: string; headSha: string };
type Check = { result: "pass" } | { result: "fail"; detail: string };

export interface ProductionRead extends FlagSources {
  gates: Gates;
  failures: string[];
}

interface ProductionFacts {
  turnOns: FlagChange[];
  appTurnOns: FlagChange[];
  unreadable: string[];
}

const OPEN_QUESTION =
  "No accepted way exists yet, so ask owner-main. The open question is https://github.com/corekraft/kore/issues/8895";

const listOf = (flags: readonly FlagChange[]): string =>
  flags.map((f) => `${f.flag} in ${f.environment}`).join(", ");

const environmentsOf = (flags: readonly FlagChange[]): string =>
  [...new Set(flags.map((f) => f.environment))].join(", ");

const NO_GATES: Gates = {
  before: new Map<string, string>(),
  after: new Map<string, string>(),
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const overlayPath = (environment: string): string =>
  `infra/environments/${environment}/environment.yaml`;

function unparsedOverlays(overlays: readonly BaseOverlay[]): string[] {
  return overlays
    .filter((overlay) => overlay.features === null)
    .map(
      (overlay) =>
        `${overlayPath(overlay.environment)} has no readable features map, so its production flag is unknown. Check that the file parses as JSON, then rerun the precheck`,
    );
}

export const touchesFlagFile = (files: readonly ChangedFile[]): boolean =>
  files.some(
    (file) => OVERLAY.test(file.path) || APP_FLAG_FILE.test(file.path),
  );

export async function productionRead(
  pattern: Pattern,
  api: Api,
  repo: string,
  view: View,
  files: readonly ChangedFile[],
): Promise<ProductionRead> {
  if (pattern === "feature-flagged" || pattern === NONE) {
    const sources = await flagSources(
      api,
      repo,
      view,
      files,
      pattern === "feature-flagged",
    );
    const gates: Gates =
      pattern === "feature-flagged"
        ? {
            ...(await gateTextsOf(
              api,
              repo,
              view.baseSha,
              view.headSha,
              files,
            )),
            ...(await featureGatesOf(sources.overlays, api, repo, view, files)),
            ...(await appDeclaredGatesOf(api, repo, view.headSha, files)),
          }
        : NO_GATES;
    return { ...sources, gates, failures: unparsedOverlays(sources.overlays) };
  }
  if (!touchesFlagFile(files)) {
    return { overlays: [], constants: [], gates: NO_GATES, failures: [] };
  }
  try {
    const overlays = await baseOverlays(api, repo, view.baseSha, view.headSha);
    return {
      overlays,
      constants: [],
      gates: NO_GATES,
      failures: unparsedOverlays(overlays),
    };
  } catch (error) {
    return {
      overlays: [],
      constants: [],
      gates: NO_GATES,
      failures: [
        `infra/environments could not be read, so no production overlay is known: ${messageOf(error)}. Check that the environment listing reads at the merge base, then rerun the precheck`,
      ],
    };
  }
}

const turnsOnIn = (
  flags: readonly FlagChange[],
  overlays: readonly BaseOverlay[],
): FlagChange[] =>
  flags.filter(
    (f) =>
      f.value &&
      overlays.some(
        (o) => o.environment === f.environment && o.production === true,
      ),
  );

function productionFactsOf(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
): ProductionFacts {
  return {
    turnOns: turnsOnIn(flagChanges(files), overlays),
    appTurnOns: turnsOnIn(appFlagChanges(files), overlays),
    unreadable: unreadableAppFlagFiles(files, overlays),
  };
}

export function productionMismatch(
  pattern: Pattern,
  facts: ProductionFacts,
): string | undefined {
  if (facts.unreadable.length > 0) {
    return `${pattern}, but the check cannot read the value of a flag in ${facts.unreadable.join(", ")}, an app flag file of a production environment, where each value must be true or false. ${OPEN_QUESTION}`;
  }
  if (facts.turnOns.length > 0) {
    return `${pattern}, but the diff turns on ${listOf(facts.turnOns)}, and ${environmentsOf(facts.turnOns)} is a production environment: declare activation. Its activation is a change of its own, with Safety pattern: activation, and the turn-on needs a recorded verification outcome`;
  }
  if (facts.appTurnOns.length > 0) {
    return `${pattern}, but the diff turns on ${listOf(facts.appTurnOns)} through an app flag file, and ${environmentsOf(facts.appTurnOns)} is a production environment. ${OPEN_QUESTION}`;
  }
  return undefined;
}

export function productionTurnOnOf(
  pattern: Pattern,
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  failures: readonly string[],
): Check | undefined {
  if (!touchesFlagFile(files)) {
    return undefined;
  }
  const mismatch = productionMismatch(
    pattern,
    productionFactsOf(files, overlays),
  );
  const reasons =
    mismatch === undefined ? [...failures] : [...failures, mismatch];
  return reasons.length === 0
    ? { result: "pass" }
    : { result: "fail", detail: reasons.join("; ") };
}

export function withAppFlagMode(
  hints: Hints,
  pattern: Pattern,
  overlays: readonly BaseOverlay[],
  mode: AppFlagRefusalMode | undefined,
): Hints {
  return pattern === "feature-flagged"
    ? { ...hints, ...appFlagModeGate(overlays, mode) }
    : hints;
}
