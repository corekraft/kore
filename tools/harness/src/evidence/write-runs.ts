import type { Runner } from "../runtime/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { contractReady, contractRuns } from "./contract.js";
import { installDependencies, touchedPackages } from "./dependencies.js";
import type { OutcomeReader, Profile } from "./profile.js";
import type { Proof, Run } from "./section.js";

export interface EvidenceInput {
  pr: number;
  repo: string;
  root: string;
  commands: readonly string[];
  tests?: readonly string[];
  noTestFails?: boolean;
  diagram?: { path: string; read: (path: string) => Promise<string> };
  env: Readonly<Record<string, string | undefined>>;
  recordedOutcome?: OutcomeReader;
  provenance?: () => Promise<boolean>;
  sign(body: string): { body: string } | { error: string };
}

export interface EvidenceResult {
  head: string;
  runs: Run[];
  proof?: Proof;
  profile: Profile;
  noTestFails?: boolean;
}

export interface RunsInput {
  pr: number;
  root: string;
  head: string;
  paths: readonly string[];
  commands: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  contract?: { mergeBase: string };
}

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
