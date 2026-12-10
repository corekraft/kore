import {
  FLAG_MANIFEST,
  FlagError,
  findProof,
  parseManifest,
  VPS_ENVIRONMENT,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import type { TreeDeps } from "../kb/index.js";
import type { Ledger } from "../ledger/index.js";
import {
  CommandError,
  type Clock,
  type FileSystem,
  type Runner,
} from "../runtime/index.js";
import { batchedIssues } from "./batched-issues.js";
import type { EvidenceSource } from "./gather.js";

export interface SourceInput {
  runner: Runner;
  fs: FileSystem;
  clock: Clock;
  root: string;
  tree: TreeDeps;
  ledger: Pick<Ledger, "list">;
}

export function evidenceSource(input: SourceInput): EvidenceSource {
  const { runner, root, tree, ledger, fs, clock } = input;
  return {
    issues(numbers) {
      return batchedIssues(runner, root, numbers);
    },
    async declaredFlags() {
      const text = tree.read(FLAG_MANIFEST);
      if (text === null) {
        throw new CommandError(
          `${FLAG_MANIFEST} is missing, so the flags in code cannot be read. Restore the flag manifest, then rerun.`,
        );
      }
      try {
        return new Set(parseManifest(text).map((entry) => entry.name));
      } catch (error) {
        if (!(error instanceof FlagError)) {
          throw error;
        }
        throw new CommandError(error.message);
      }
    },
    async activations() {
      const found = await ledger.list({ kind: "flag.activated" });
      return new Set(
        found.events.flatMap((event) =>
          event.label === undefined ? [] : [event.label],
        ),
      );
    },
    async liveRun(flag) {
      const repo = new IdeaRepository(fs, clock, root);
      const proof = await findProof(repo, flag, VPS_ENVIRONMENT);
      return proof?.source === "live-run";
    },
  };
}
