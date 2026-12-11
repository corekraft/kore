import {
  FlagError,
  keepsLocalEntry,
  parseManifest,
  readManifestText,
  remainingReferences,
  retireRefusals,
  type Reference,
} from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { retireEdits, type RetireEdits } from "./flag-retire-edits.js";
import { retireFactsOf } from "./flag-retire-facts.js";
import { retireHelp } from "./flag-retire-help.js";
import { retiredEvent, writeEditsThen } from "./flag-retire-write.js";
import { guarded, releaseLock, root } from "./flag-command-helpers.js";
import { openLedger } from "./ledger-commands.js";

function retireTarget(context: CommandContext): string {
  const flag = context.operand;
  if (flag === undefined) {
    throw new FlagError("Missing flag name; run `harness flag retire <flag>`.");
  }
  return flag;
}

function retirementText(
  flag: string,
  edits: RetireEdits,
  references: Reference[],
): string {
  const overlays = edits.overlays.map((o) => o.path);
  const changes =
    edits.kept.length === 0
      ? [`removed from ${[...overlays, edits.manifest.path].join(", ")}`]
      : [
          ...overlays.map((path) => `removed from ${path}`),
          `marked retired in ${edits.manifest.path}`,
        ];
  const lines = [
    `Retired flag ${flag}: ${changes.join("; ")}; flag.retired recorded.`,
  ];
  if (edits.kept.length > 0) {
    lines.push(
      `Kept ${flag} in ${edits.kept.join(", ")}: the local overlay keeps it true, and the catalog marks it retired, so an older harness bundle still reads it on.`,
    );
  }
  if (references.length === 0) {
    lines.push(`No remaining reference to ${flag}.`);
  } else {
    lines.push(`Remaining references to ${flag} for the writer to delete:`);
    for (const reference of references) {
      lines.push(`  ${reference.path}:${reference.line}: ${reference.text}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function retirementJson(
  flag: string,
  edits: RetireEdits,
  references: Reference[],
): string {
  return `${JSON.stringify({
    flag,
    retired: true,
    overlays: edits.overlays.map((o) => o.path),
    ...(edits.kept.length > 0 ? { kept: edits.kept } : {}),
    manifest: edits.manifest.path,
    references,
  })}\n`;
}

async function retireFlag(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const flag = retireTarget(context);
  const base = await root(context);
  const manifestText = await readManifestText(deps.fs, base);
  const manifest = parseManifest(manifestText);
  const entry = manifest.find((e) => e.name === flag);
  const opened = await openLedger(context);
  if ("error" in opened) {
    throw new FlagError(opened.error);
  }
  const facts = await retireFactsOf({
    fs: deps.fs,
    clock: deps.clock,
    base,
    ledger: opened.ledger,
    release: await releaseLock(context, base),
    flag,
    entry,
    manifest,
  });
  const reasons = retireRefusals(facts);
  if (reasons.length > 0) {
    throw new FlagError(
      `${flag} is not eligible to retire: ${reasons.join("; ")}. No file or ledger event was written.`,
    );
  }
  const edits = await retireEdits(
    deps.fs,
    base,
    flag,
    manifestText,
    keepsLocalEntry(facts),
  );
  const event = retiredEvent(flag, deps.clock.now());
  await remainingReferences(deps.runner, base, flag);
  const references = await writeEditsThen(deps.fs, base, edits, async () => {
    const left = await remainingReferences(deps.runner, base, flag);
    const logged = await opened.ledger.record(event);
    if (!logged.ok) {
      throw new FlagError(
        `${flag} is not retired: its flag.retired ledger event was rejected: ${logged.message}. The files were put back, so nothing changed: fix the ledger, then rerun.`,
      );
    }
    return left;
  });
  const unkept = references.filter(
    (reference) => !edits.kept.includes(reference.path),
  );
  deps.stdout(
    json
      ? retirementJson(flag, edits, unkept)
      : retirementText(flag, edits, unkept),
  );
  return 0;
}

export const retire: Command = {
  help: retireHelp,
  summary:
    "retire a feature flag that has soaked on in every environment it applies to, or a feature or harness flag proven and activated in local, and list what still names it",
  operand: "flag",
  options: { ledger: "string", "chart-lock": "string" },
  run: (context) => guarded(context, () => retireFlag(context)),
};
