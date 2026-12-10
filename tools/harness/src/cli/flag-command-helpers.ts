import type { CommandContext, FileSystem } from "../runtime/index.js";
import {
  activationProof,
  activationProofWithRunGate,
  assertMayTurnOn,
  clearanceAccepted,
  clearanceProof,
  FlagError,
  flagRequires,
  parseReleaseLock,
  proofEnvironments,
  runGateOn,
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

export async function assertCanTurnOn(
  fs: FileSystem,
  base: string,
  overlay: Overlay,
  flag: string,
): Promise<void> {
  assertMayTurnOn(overlay, flag, await flagRequires(fs, base, flag));
  await assertReplayed(fs, base, flag);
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
  const production = overlay.production === true;
  const found = (await runGateOn(deps.fs, base))
    ? await activationProofWithRunGate(
        repo,
        flag,
        outcomeEnvironment,
        release,
        production,
      )
    : await activationProof(
        repo,
        flag,
        outcomeEnvironment,
        release,
        production,
      );
  if (found.proof !== undefined) {
    return found;
  }
  const cleared = await clearanceProof(repo, flag, environment, () =>
    clearanceAccepted(deps.fs, base),
  );
  return { proof: cleared, refused: found.refused };
}
