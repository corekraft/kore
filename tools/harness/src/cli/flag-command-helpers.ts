import type { CommandContext, FileSystem } from "../runtime/index.js";
import {
  assertMayTurnOn,
  clearanceAccepted,
  FlagError,
  flagRequires,
  LOCAL_ENVIRONMENT,
  nonprodClearanceAccepted,
  parseManifest,
  parseReleaseLock,
  pickActivationProof,
  proofEnvironments,
  readManifestText,
  readOverlay,
  type ActivationProof,
  type Overlay,
  type ReleaseLock,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import { noneReplayGate, PATTERN_NONE_FLAG } from "../judge/index.js";

export const FAILED = 1;

export function text(options: CommandContext["options"], key: string) {
  const value = options[key];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

export async function guarded(
  { json, deps }: CommandContext,
  action: () => Promise<number>,
): Promise<number> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof FlagError)) {
      throw error;
    }
    const prefix = json ? `${JSON.stringify({ error: error.message })}\n` : "";
    deps.stderr(`${prefix}${error.message}\n`);
    return FAILED;
  }
}

export async function root(context: CommandContext): Promise<string> {
  return await context.deps.root().catch((cause: unknown) => {
    throw new FlagError(cause instanceof Error ? cause.message : String(cause));
  });
}

export async function releaseLock(context: CommandContext, base: string) {
  const path = text(context.options, "chart-lock");
  if (path === undefined) {
    return undefined;
  }
  const lockText = await context.deps.fs
    .readFile(path.startsWith("/") ? path : `${base}/${path}`)
    .catch((cause: unknown) => {
      throw new FlagError(
        `Cannot read the release chart lock ${path}: ${cause instanceof Error ? cause.message : String(cause)}. Pass --chart-lock <platform-charts.lock.json> attached to the release.`,
      );
    });
  return parseReleaseLock(lockText, path);
}

export async function assertReplayed(
  fs: FileSystem,
  base: string,
  flag: string,
): Promise<void> {
  if (flag !== PATTERN_NONE_FLAG) {
    return;
  }
  const blocked = await noneReplayGate(fs, base);
  if (blocked !== undefined) {
    throw new FlagError(blocked);
  }
}

const NOT_APPLICABLE_FLAG = "flag-activate-refuses-not-applicable";

async function notApplicableRefused(
  fs: FileSystem,
  base: string,
  overlay: Overlay,
): Promise<boolean> {
  if (overlay.environment === LOCAL_ENVIRONMENT) {
    return overlay.features[NOT_APPLICABLE_FLAG] === true;
  }
  const local = await readOverlay(fs, base, LOCAL_ENVIRONMENT);
  return local.features[NOT_APPLICABLE_FLAG] === true;
}

async function assertApplicable(
  fs: FileSystem,
  base: string,
  overlay: Overlay,
  flag: string,
): Promise<void> {
  const entry = parseManifest(await readManifestText(fs, base)).find(
    (candidate) => candidate.name === flag,
  );
  if (entry === undefined) {
    return;
  }
  const environment = overlay.environment;
  const marked = entry.notApplicable.includes(environment);
  const listed = entry.applies.includes(environment);
  if (!marked && listed) {
    return;
  }
  if (!(await notApplicableRefused(fs, base, overlay))) {
    return;
  }
  const reason = entry.reason === undefined ? "" : ` (${entry.reason})`;
  const detail = marked
    ? `marks ${flag} not applicable to ${environment}${reason}`
    : `lists ${entry.applies.join(", ") || "no environment"} in applies, not ${environment}`;
  throw new FlagError(
    `${flag} is not applicable to ${environment}: infra/catalog/flags.yaml ${detail}, so ${overlay.path} is unchanged. Pass a flag that applies to ${environment}, or check the flag name, then rerun.`,
  );
}

export async function assertCanTurnOn(
  fs: FileSystem,
  base: string,
  overlay: Overlay,
  flag: string,
): Promise<void> {
  assertMayTurnOn(overlay, flag, await flagRequires(fs, base, flag));
  await assertReplayed(fs, base, flag);
  await assertApplicable(fs, base, overlay, flag);
}

export interface ActivationAsk {
  flag: string;
  environment: string;
  overlay: Overlay;
  release: ReleaseLock | undefined;
}

export async function activationFor(
  context: CommandContext,
  base: string,
  ask: ActivationAsk,
): Promise<ActivationProof> {
  const { deps } = context;
  const { flag, environment, overlay, release } = ask;
  const repo = new IdeaRepository(deps.fs, deps.clock, base);
  const outcomeEnvironment = await proofEnvironments(deps.fs, base, overlay);
  return pickActivationProof(repo, flag, outcomeEnvironment, environment, {
    release,
    production: overlay.production === true,
    nonprodAccepted: () => nonprodClearanceAccepted(deps.fs, base),
    clearance: () => clearanceAccepted(deps.fs, base),
  });
}
