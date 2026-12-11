import type { CommandContext } from "../runtime/index.js";
import {
  FlagError,
  LOCAL_ENVIRONMENT,
  VPS_ENVIRONMENT,
  parseManifest,
  readManifestText,
  readOverlay,
  withFlagOn,
  type Overlay,
} from "../flag/index.js";
import type { Ledger } from "../ledger/index.js";
import { assertCanTurnOn } from "./flag-command-helpers.js";
import { recordedLabels } from "./flag-activation-records.js";
import { openLedger } from "./ledger-commands.js";

const MERGE_RUN_FLAG = "flag-activate-accepts-merge-run";

interface MergeRunAsk {
  flag: string;
  environment: string;
  overlay: Overlay;
  source: string;
}

async function assertMergeRunOpen(
  { deps }: CommandContext,
  base: string,
  { flag, environment, overlay, source }: MergeRunAsk,
): Promise<void> {
  const local = await readOverlay(deps.fs, base, LOCAL_ENVIRONMENT);
  if (local.features[MERGE_RUN_FLAG] !== true) {
    throw new FlagError(
      `--source merge-run is not available: ${MERGE_RUN_FLAG} is off in ${local.path}, so ${overlay.path} is unchanged. Run \`harness flag activate ${flag} --environment ${environment}\` without --source.`,
    );
  }
  if (source !== "merge-run") {
    throw new FlagError(
      `--source takes only merge-run; it is \`${source}\`. Pass --source merge-run, or omit --source, then rerun.`,
    );
  }
  if (overlay.environment !== VPS_ENVIRONMENT || overlay.production !== true) {
    throw new FlagError(
      `--source merge-run is for the vps environment only, and only when its overlay is marked production; ${environment} is not, so ${overlay.path} is unchanged. Rerun without --source to use a live run.`,
    );
  }
}

async function assertMergeRunApplies(
  { deps }: CommandContext,
  base: string,
  { flag, environment, overlay }: MergeRunAsk,
): Promise<void> {
  await assertCanTurnOn(deps.fs, base, overlay, flag);
  const entry = parseManifest(await readManifestText(deps.fs, base)).find(
    (candidate) => candidate.name === flag,
  );
  const applies = entry?.applies ?? [];
  if (!applies.includes(environment)) {
    throw new FlagError(
      `${flag} does not apply to ${environment} (infra/catalog/flags.yaml lists ${applies.join(", ") || "no environment"}), so ${overlay.path} is unchanged. Pass a flag that applies to ${environment}, or check the flag name, then rerun.`,
    );
  }
  if (overlay.features[flag] === true) {
    throw new FlagError(
      `${flag} is already on in ${environment}, so there is no merge to run; ${overlay.path} is unchanged. Record its outcome with \`harness outcome record\`, then run \`harness flag activate ${flag} --environment ${environment}\` without --source.`,
    );
  }
}

async function assertOneNewFlag(
  recorded: Set<string>,
  { flag, environment, overlay }: MergeRunAsk,
): Promise<void> {
  const others = Object.keys(overlay.features).filter(
    (name) =>
      name !== flag &&
      overlay.features[name] === true &&
      !recorded.has(`${name}@${environment}`),
  );
  if (others.length > 0) {
    throw new FlagError(
      `One new flag per merge: ${others.join(", ")} ${others.length === 1 ? "is" : "are"} on in ${environment} with no recorded activation, so ${overlay.path} is unchanged. Record their outcomes with \`harness outcome record\` and activate them with \`harness flag activate <flag> --environment ${environment}\` without --source, or turn them off, then rerun.`,
    );
  }
}

async function recordPending(
  ledger: Ledger,
  { deps }: CommandContext,
  { flag, environment, overlay }: MergeRunAsk,
): Promise<void> {
  const event = await ledger.record({
    source: "claude",
    kind: "flag.activation-pending",
    occurredAt: deps.clock.now().toISOString(),
    label: `${flag}@${environment}`,
  });
  if (!event.ok) {
    throw new FlagError(
      `${flag} is on in ${environment}, but its pending activation was not recorded: ${event.message} The overlay is restored, so ${overlay.path} is unchanged. Fix the ledger, then rerun \`harness flag activate ${flag} --environment ${environment} --source merge-run\`.`,
    );
  }
}

export async function mergeRunActivate(
  context: CommandContext,
  base: string,
  ask: MergeRunAsk,
): Promise<number> {
  const { flag, environment, overlay } = ask;
  await assertMergeRunOpen(context, base, ask);
  await assertMergeRunApplies(context, base, ask);
  const opened = await openLedger(context);
  if ("error" in opened) {
    throw new FlagError(opened.error);
  }
  await assertOneNewFlag(await recordedLabels(opened.ledger), ask);
  const path = `${base}/${overlay.path}`;
  await context.deps.fs.writeFile(path, withFlagOn(overlay, flag));
  try {
    await recordPending(opened.ledger, context, ask);
  } catch (error) {
    await context.deps.fs.writeFile(path, overlay.text);
    throw error;
  }
  context.deps.stdout(
    context.json
      ? `${JSON.stringify({ flag, environment, source: "merge-run" })}\n`
      : `Flag ${flag} is on in ${environment}; the merge is its run, and its activation is pending until a verification outcome is recorded and \`harness flag activate ${flag} --environment ${environment}\` runs without --source.\n`,
  );
  return 0;
}
