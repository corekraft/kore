import { resolve } from "node:path";
import {
  DEFAULT_LEDGER,
  Ledger,
  type SendBackCategory,
} from "../ledger/index.js";
import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

const LABEL_MAX = 100;

export interface SentBack {
  pr: number;
  label: string;
  category: SendBackCategory;
}

export function sendBackLabel(reason: string, head: string): string {
  const tail = ` @${head.slice(0, 7)}`;
  const line = reason
    .split("")
    .map((ch) =>
      ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f ? " " : ch,
    )
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  const room = LABEL_MAX - tail.length;
  return `${line.length <= room ? line : `${line.slice(0, room - 1)}…`}${tail}`;
}

export async function sendBackLedgerOf(
  deps: Pick<CliDeps, "env" | "runner" | "bundleUrl" | "fs" | "clock" | "ids">,
): Promise<Ledger> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so there is no ledger to record to. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  return new Ledger(
    deps.fs,
    deps.clock,
    deps.ids,
    resolve(main, DEFAULT_LEDGER),
  );
}

export async function recordSendBackEvent(
  ledger: Ledger,
  clock: Pick<CliDeps["clock"], "now">,
  sent: SentBack,
  rerun: string,
): Promise<void> {
  const { pr, label, category } = sent;
  const logged = await ledger.list({ kind: "send-back" });
  const newest = logged.events.filter((e) => e.number === pr).at(-1);
  if (newest?.label === label && newest?.category === category) {
    return;
  }
  const event = await ledger.record({
    source: "github",
    kind: "send-back",
    occurredAt: clock.now().toISOString(),
    number: pr,
    label,
    category,
  });
  if (!event.ok) {
    throw new JudgeError(
      `The reason is on PR #${pr}, but its ledger event was rejected: ${event.message} Fix the ledger, then rerun \`${rerun}\`; the comment is not posted twice.`,
    );
  }
}
