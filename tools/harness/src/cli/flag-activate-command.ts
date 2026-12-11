import { Ledger } from "../ledger/index.js";
import { openLedger } from "./ledger-commands.js";
import { mergeRunActivate } from "./flag-activate-merge-run.js";
import {
  activationReport,
  noOutcomeMessage,
} from "./flag-activate-messages.js";
import { provenanceOn } from "./outcome-provenance.js";
import type {
  Command,
  CommandContext,
  CommandHelp,
  FileSystem,
} from "../runtime/index.js";
import {
  FlagError,
  LOCAL_ENVIRONMENT,
  MEASUREMENT_PROOF,
  RUN_GATE_FLAG,
  clearanceAccepted,
  isRunRefusal,
  isWaiverRefusal,
  measuresInLocal,
  parseManifest,
  readManifestText,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import type { ManifestEntry, Overlay, Proof } from "../flag/index.js";
import {
  activationFor,
  assertCanTurnOn,
  guarded,
  releaseLock,
  root,
  text,
} from "./flag-command-helpers.js";

async function clearanceOn(
  { deps }: CommandContext,
  base: string,
  environment: string,
): Promise<boolean> {
  return (
    environment !== LOCAL_ENVIRONMENT &&
    (await clearanceAccepted(deps.fs, base))
  );
}

type Evidence = { idea: string } | { proof: typeof MEASUREMENT_PROOF };

async function recordActivation(
  ledger: Ledger,
  { deps }: CommandContext,
  flag: string,
  environment: string,
  evidence: Evidence,
): Promise<void> {
  const event = await ledger.record({
    source: "claude",
    kind: "flag.activated",
    occurredAt: deps.clock.now().toISOString(),
    ...evidence,
    label: `${flag}@${environment}`,
  });
  if (!event.ok) {
    throw new FlagError(
      `${flag} is on in ${environment}, but its ledger event was rejected: ${event.message} Fix the ledger, then rerun \`harness flag activate ${flag} --environment ${environment}\` to record it.`,
    );
  }
}

function activationTarget(context: CommandContext) {
  const flag = context.operand;
  if (flag === undefined) {
    throw new FlagError(
      "Missing flag name; run `harness flag activate <flag> --environment <env>`.",
    );
  }
  const environment = text(context.options, "environment");
  if (environment === undefined) {
    throw new FlagError(
      "Missing --environment; run `harness flag activate <flag> --environment <env>`.",
    );
  }
  return { flag, environment };
}

async function activateByMergeRun(
  context: CommandContext,
  source: string,
): Promise<number> {
  const { flag, environment } = activationTarget(context);
  const base = await root(context);
  const overlay = await readOverlay(context.deps.fs, base, environment);
  return await mergeRunActivate(context, base, {
    flag,
    environment,
    overlay,
    source,
  });
}

interface Unproven {
  flag: string;
  environment: string;
  overlay: Overlay;
}

async function refusalFor(
  context: CommandContext,
  base: string,
  { flag, environment, overlay }: Unproven,
  refused: string[],
): Promise<FlagError> {
  if (refused.every(isRunRefusal)) {
    return new FlagError(
      `No live run of ${flag} in ${environment} counts, so ${overlay.path} is unchanged: ${refused.join("; ")}.`,
    );
  }
  const { deps } = context;
  const clearance = await clearanceOn(context, base, environment);
  return new FlagError(
    refused.every(isWaiverRefusal)
      ? `${refused.join("; ")}. ${noOutcomeMessage(flag, environment, overlay, clearance, await provenanceOn(deps.fs, base))}`
      : `No live run of ${flag} in ${environment} counts, so ${overlay.path} is unchanged: ${refused.join("; ")}. Re-prove it live on charts equal to the release chart lock, then record a new verification outcome with --lock and --charts${(await provenanceOn(deps.fs, base)) ? " and --path <flagged path>" : ""}.${clearance ? " A release-gate clearance of local proof counts too (ADR 0188)." : ""}`,
  );
}

async function declaredEntry(
  fs: FileSystem,
  base: string,
  flag: string,
): Promise<ManifestEntry | undefined> {
  const manifest = parseManifest(await readManifestText(fs, base));
  const entry = manifest.find((found) => found.name === flag);
  if (entry?.retired === true) {
    throw new FlagError(
      `${flag} is retired, so flag activate changes nothing: its entries stay until a later change can show that no older harness bundle reads them. Check the flag name, then rerun.`,
    );
  }
  return entry;
}

interface Basis {
  proof: Proof | undefined;
  refused: string[];
}

async function basisOf(
  context: CommandContext,
  base: string,
  ask: Unproven,
  entry: ManifestEntry | undefined,
): Promise<Basis> {
  const { flag, environment, overlay } = ask;
  const found = await activationFor(context, base, {
    flag,
    environment,
    overlay,
    release: await releaseLock(context, base),
  });
  if (found.proof !== undefined) {
    return { proof: found.proof, refused: found.refused };
  }
  if (found.refused.length > 0) {
    throw await refusalFor(context, base, ask, found.refused);
  }
  if (measuresInLocal(entry, overlay)) {
    return { proof: undefined, refused: [] };
  }
  throw new FlagError(
    noOutcomeMessage(
      flag,
      environment,
      overlay,
      await clearanceOn(context, base, environment),
      await provenanceOn(context.deps.fs, base),
    ),
  );
}

async function activateFlag(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const { flag, environment } = activationTarget(context);
  const base = await root(context);
  const entry = await declaredEntry(deps.fs, base, flag);
  const overlay = await readOverlay(deps.fs, base, environment);
  await assertCanTurnOn(deps.fs, base, overlay, flag);
  const { proof, refused } = await basisOf(
    context,
    base,
    { flag, environment, overlay },
    entry,
  );
  const opened = await openLedger(context);
  if ("error" in opened) {
    throw new FlagError(opened.error);
  }
  const label = `${flag}@${environment}`;
  const logged = await opened.ledger.list({ kind: "flag.activated" });
  const recorded = logged.events.some((e) => e.label === label);
  const turningOn = overlay.features[flag] !== true;
  if (turningOn) {
    await deps.fs.writeFile(
      `${base}/${overlay.path}`,
      withFlagOn(overlay, flag),
    );
  }
  if (turningOn || !recorded) {
    await recordActivation(
      opened.ledger,
      context,
      flag,
      environment,
      proof === undefined ? { proof: MEASUREMENT_PROOF } : { idea: proof.idea },
    );
  }
  deps.stdout(activationReport(flag, environment, proof, refused, json));
  return 0;
}

const activateHelp: CommandHelp = {
  purpose:
    "Turns a feature flag on in an environment overlay (infra/environments/<environment>/environment.yaml) and records a flag.activated ledger event. It turns the flag on only when a confirmed verification outcome for that flag and environment is recorded, from a live run or an owner waiver; without one it changes nothing, except in local: a harness flag there is turned on with no outcome, for measurement, and its ledger event names the proof as measurement. A feature flag, and any flag in another environment, still needs the outcome. With --source merge-run in vps, the merge that carries the flag is the run: the overlay turns on, and no outcome is read or recorded. An outcome is matched by the overlay's name. When the local overlay turns flag-proof-kube-context on (off by default), an outcome is matched by the overlay's name or its kubeContext (vps by kore-vps), and every environment overlay is read; the kubeContext counts only when it is not REQUIRED, is not the name of a different overlay, and no other overlay sets it. An outcome under any other environment does not count. When the local overlay turns flag-activate-accepts-clearance on, a non-local environment also takes a recorded release-gate clearance of local proof for the flag, in place of its own live run (ADR 0188). With loop-owner-stop on in the main checkout's local overlay (off by default), a loop session, one with KORE_ROLE set, is refused for every environment while the owner's hold all on #1923 stands, until the owner writes an untagged resume. In an environment the overlay marks production (ADR 0147) an owner waiver is not accepted: a live run turns the flag on there, or a clearance when the clearance flag is on (ADR 0188). With " +
    RUN_GATE_FLAG +
    ' on in the local overlay (off by default), a confirmed live run is refused when its shared run, named by its Run line, holds a refuted or inconclusive verification; the refusal names the failed flag and its record, and a rerun under a new run name counts. For judge-pattern-none it also refuses until harness judge replay-none has recorded a pass under the current none rule ("A change no pattern fits declares none, with one reason", docs/decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md).',
  when: "After a live run of the flag in the environment has been recorded with harness outcome record, to turn the flag on in that environment. To start the measurement window of a harness flag in local, before any outcome exists, with no --source. With --source merge-run in vps, after the merge that carries the flag, to turn it on with no outcome.",
  whenNot:
    "To see which flags that are on lack proof: use flag audit. To record a live run or a waiver: use outcome record (a flag live run needs --path <flagged path> while the local overlay turns proof-provenance on), then return here. Do not edit the overlay by hand to turn a flag on: a flag the overlay does not declare is refused; declare it as false first.",
  flags: {
    environment:
      "The environment whose overlay turns the flag on, such as local. Required: the command never picks one for you.",
    ledger:
      "The ledger file the flag.activated event is recorded in, relative to the working directory; by default the shared ledger of the main checkout.",
    "chart-lock":
      "The release's platform-charts.lock.json, for a live run that recorded a main chart lock: the run counts only when its charts equal this release lock. A relative path is read from the repository root.",
    source:
      "Only merge-run, on vps: the merge that carries the flag is its run, so no outcome is needed and no event is recorded. Needs flag-activate-accepts-merge-run on in local.",
  },
  operand:
    "The feature flag to turn on, as declared in the environment overlay.",
  examples: [
    {
      command: "harness flag activate ingress-agentgateway --environment local",
      shows:
        "with no confirmed verification outcome for the feature flag ingress-agentgateway in local, the overlay is unchanged and the command exits 1, naming the outcome to record",
    },
    {
      command: "harness flag activate review-delta --environment local",
      shows:
        "with no outcome, for a harness flag in local, the flag is on for measurement, and the output names the measurement proof",
    },
    {
      command:
        "harness flag activate behind-main-notice --environment local --chart-lock platform-charts.lock.json",
      shows:
        "the flag on in the local overlay and its proof named, when a live run's charts equal the release lock",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the flag is on in the overlay and its proof is named; with --source merge-run, the flag is on and the merge is its run, with no proof named; a rerun on a flag already on only repairs a missing ledger event",
    },
    {
      code: 1,
      meaning:
        "refused and the overlay is unchanged. Both paths refuse a missing operand or --environment, an environment with no overlay, a flag the overlay does not declare, a flag whose required flag (infra/catalog/flags.yaml) is off in the environment, a ledger that cannot be opened, or, for a loop session with loop-owner-stop on, the owner's hold all standing or #1923 unreadable, or, for a loop session, the main checkout cannot be found from the harness bundle's location (with loop-owner-stop on or off). With --source, also: flag-activate-accepts-merge-run off in local, a source other than merge-run, an environment other than a production vps overlay, a flag the catalog does not apply to vps, a flag already on, or another flag on in vps with no recorded activation. Without --source, also: a flag the manifest marks retired, with flag-proof-kube-context on, any environment overlay that cannot be read, no confirmed verification outcome (a harness flag in local is measured instead, not refused), an owner waiver in a production environment, a live run whose shared run failed while " +
        RUN_GATE_FLAG +
        " is on, a live run whose charts differ from --chart-lock, an unreadable chart lock, or, for judge-pattern-none, no pass recorded by harness judge replay-none under the current none rule. Also when the flag is on but its ledger event is rejected: the flag stays on, and a rerun records the event.",
    },
    {
      code: 2,
      meaning: "a flag the command does not declare, or a flag with no value",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "when the flag is off, rewrites its false entry to true in infra/environments/<environment>/environment.yaml and appends one flag.activated event to the ledger, which names the measurement proof and no idea when the flag is measured in local; with --source merge-run it rewrites the entry and appends no event; a refused run writes nothing",
  },
  seeAlso: ["flag audit", "outcome record", "judge replay-none"],
};

export const activate: Command = {
  help: activateHelp,
  summary:
    "turn a flag on in an overlay after a recorded outcome, or with --source merge-run",
  operand: "flag",
  options: {
    environment: "string",
    ledger: "string",
    "chart-lock": "string",
    source: "string",
  },
  run: (context) =>
    guarded(context, () => {
      const source = text(context.options, "source");
      return source === undefined
        ? activateFlag(context)
        : activateByMergeRun(context, source);
    }),
};
