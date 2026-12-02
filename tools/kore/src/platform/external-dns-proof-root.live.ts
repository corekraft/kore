import { join } from "node:path";
import type { Environment } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { throwawayEnvironment } from "./external-dns-proof.live.js";

export interface ProofRootFiles {
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
}

export interface ProofRootOptions {
  root: string;
  dest: string;
  runner: Runner;
  files: ProofRootFiles;
}

export async function prepareProofRoot(
  options: ProofRootOptions,
): Promise<string> {
  const { root, dest, runner, files } = options;
  const added = await runner.run(
    "git",
    ["worktree", "add", "--detach", dest, "HEAD"],
    { cwd: root, capture: true },
  );
  if (added.code !== 0) {
    throw new Error(
      `the throwaway copy could not be made at ${dest}: ${added.stderr.trim() || "git worktree add failed"}. Choose a directory that does not exist, or remove an old copy with git worktree remove`,
    );
  }
  const path = join(dest, "infra/environments/local/environment.yaml");
  const environment = JSON.parse(
    await files.read(path),
  ) as unknown as Environment;
  await files.write(
    path,
    `${JSON.stringify(throwawayEnvironment(environment), null, 2)}\n`,
  );
  return dest;
}
