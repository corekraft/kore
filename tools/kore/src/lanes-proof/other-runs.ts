import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import {
  checkoutPath,
  image,
  project,
  workingDirLabel,
} from "./settings.js";

export async function runsBesideThePlainRun(runner: Runner) {
  const listed = await runner.run("docker", [
    "ps",
    "--all",
    "--format",
    `{{.Label "com.docker.compose.project"}}`,
  ]);
  const names = listed.stdout
    .split("\n")
    .filter((name) => name.startsWith(`${project}-`));
  return [...new Set(names)];
}

export async function refuseOtherRuns(runner: Runner, root: string, commit: string) {
  const listed = await runner.run("docker", [
    "ps",
    "--all",
    "--filter",
    `label=com.docker.compose.project=${project}`,
    "--format",
    `{{.Label "${workingDirLabel}"}}\t{{.Image}}`,
  ]);
  const runs = listed.stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const [dir = "", tagged = ""] = line.split("\t");
      return { dir, tagged };
    });
  const foreign = runs.find(({ dir }) => dir !== join(root, checkoutPath));
  if (foreign !== undefined) {
    const suffix = `/${checkoutPath}`;
    const checkout = foreign.dir.endsWith(suffix)
      ? foreign.dir.slice(0, -suffix.length)
      : foreign.dir;
    throw new Error(
      `lanes-proof has containers from another checkout at ${checkout}. Run \`kore lanes-proof down\` in that checkout, then run this command again.`,
    );
  }
  const prefix = `${image}:`;
  const otherTag = runs.find(
    ({ tagged }) =>
      tagged.startsWith(prefix) && tagged !== `${prefix}${commit}`,
  )?.tagged;
  if (otherTag !== undefined) {
    const other = otherTag.slice(prefix.length);
    throw new Error(
      `lanes-proof has containers of commit ${other}, not ${commit}. Check out ${other} in this checkout, run \`kore lanes-proof down\`, then run this command again.`,
    );
  }
}
