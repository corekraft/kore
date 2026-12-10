import { readFile } from "node:fs/promises";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { reasonOf, type MissingPrerequisite } from "./preflight-message.js";

const APPLIED_FILE = "/etc/kore-host-update/applied";
const COMMIT = /^[0-9a-f]{40}$/;
const NAME = "host layer";
const FIX =
  "run `mise run vps-apply` as `infra/hosts/vps/README.md` shows, from a clean checkout of a pushed commit of main";

export async function hostAppliedProblems(
  repository: Repository,
  runner: Runner,
  file = APPLIED_FILE,
): Promise<MissingPrerequisite[]> {
  let applied: string;
  try {
    applied = (await readFile(file, "utf8")).trim();
  } catch (error) {
    return [
      {
        name: NAME,
        problem: `the applied file ${file} could not be read: ${reasonOf(error)}`,
        fix: FIX,
      },
    ];
  }
  if (!COMMIT.test(applied)) {
    return [
      {
        name: NAME,
        problem: `the applied file ${file} does not hold a commit of 40 lowercase hex characters`,
        fix: FIX,
      },
    ];
  }
  let output: string;
  try {
    const result = await runner.run(
      "git",
      ["diff", "--name-only", applied, "HEAD", "--", "infra/hosts"],
      { cwd: repository.root, capture: true },
    );
    output = result.stdout;
  } catch (error) {
    return [
      {
        name: NAME,
        problem: `git diff --name-only ${applied} HEAD -- infra/hosts did not succeed: ${reasonOf(error)}`,
        fix: FIX,
      },
    ];
  }
  const changed = output.split("\n").filter((path) => path.trim() !== "");
  if (changed.length === 0) {
    return [];
  }
  return [
    {
      name: NAME,
      problem: `infra/hosts changed after the applied commit ${applied}: ${changed.join(", ")}`,
      fix: FIX,
    },
  ];
}
