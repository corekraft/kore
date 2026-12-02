// The Run part of a pull request's Evidence section: the commands run at its head, then, for a contract, each overlay's render (ADR 0195).
import type { Runner } from "../runtime/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { contractReady, contractRuns } from "./contract.js";
import { installDependencies, touchedPackages } from "./dependencies.js";
import type { Run } from "./section.js";

/** What the Run part is run for: the pull request, its head and the commands the writer named. */
export interface RunsInput {
  pr: number;
  root: string;
  head: string;
  paths: readonly string[];
  commands: readonly string[];
  /** The environment a contract's renders run in. */
  env: Readonly<Record<string, string | undefined>>;
  /** Given for a contract: its merge base, at which and at the head each overlay is rendered. */
  contract?: { mergeBase: string };
}

/** Runs each command in a detached checkout of the head, removed again whatever happens. */
async function runAtHead(runner: Runner, input: RunsInput): Promise<Run[]> {
  const site = { pr: input.pr, root: input.root };
  const dir = checkoutDir(site, "", input.head);
  await addCheckout(runner, site, dir, input.head, "head");
  try {
    await installDependencies(
      runner,
      dir,
      input.pr,
      { label: "head", commit: input.head },
      touchedPackages(input.paths),
    );
    return await runCommands(runner, dir, input.commands);
  } finally {
    await removeCheckout(runner, site, dir);
  }
}

/**
 * The Run part's runs: the commands at the head, then a contract's renders. A contract is refused
 * before any command runs when its kore CLI is not built, so a refusal leaves nothing behind.
 */
export async function runsOf(runner: Runner, input: RunsInput): Promise<Run[]> {
  if (input.contract === undefined) {
    return runAtHead(runner, input);
  }
  await contractReady(input.root);
  const headRuns = await runAtHead(runner, input);
  const renders = await contractRuns(runner, {
    pr: input.pr,
    root: input.root,
    head: input.head,
    mergeBase: input.contract.mergeBase,
    environmentVariables: input.env,
  });
  return [...headRuns, ...renders];
}
