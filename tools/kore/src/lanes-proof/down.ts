import { refuseOtherRuns } from "./other-runs.js";
import {
  compose,
  composeFile,
  image,
  project,
  type LanesProofScope,
} from "./settings.js";

export async function lanesProofDown({ root, runner }: LanesProofScope) {
  const file = composeFile(root);
  const commit = (
    await runner.run("git", ["rev-parse", "HEAD"], { cwd: root })
  ).stdout.trim();
  await refuseOtherRuns(runner, root, commit);
  const args = ["-p", project, "-f", file];
  await runner.run(compose, [...args, "down", "--volumes", "--remove-orphans"]);
  const listing = ["images", "--format", "{{.Repository}}:{{.Tag}}", image];
  const listed = await runner.run("docker", listing);
  const tags = listed.stdout.split("\n").filter((tag) => tag.trim() !== "");
  if (tags.length > 0) {
    await runner.run("docker", ["image", "rm", ...tags]);
  }
}
