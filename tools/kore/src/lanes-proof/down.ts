import { runsBesideThePlainRun, refuseOtherRuns } from "./other-runs.js";
import {
  compose,
  composeFile,
  hostLock,
  image,
  project,
  type LanesProofScope,
} from "./settings.js";

export async function lanesProofDown(scope: LanesProofScope) {
  const { root, runner } = scope;
  const file = composeFile(root);
  const commit = (
    await runner.run("git", ["rev-parse", "HEAD"], { cwd: root })
  ).stdout.trim();
  await refuseOtherRuns(runner, root, commit);
  await runner.run(compose, ["-p", project, "-f", file, "down", "--volumes", "--remove-orphans"]);
  await (scope.withLock ?? hostLock)(async () => {
    const beside = await runsBesideThePlainRun(runner);
    if (beside.length > 0) {
      throw new Error(
        `The plain run is down, but its images stay: ${beside.join(", ")} still ${beside.length === 1 ? "uses" : "use"} them. Run \`kore lanes-proof down <run name>\` for each of those runs, then run \`kore lanes-proof down\` again to remove the images.`,
      );
    }
    const listing = ["images", "--format", "{{.Repository}}:{{.Tag}}", image];
    const listed = await runner.run("docker", listing);
    const tags = listed.stdout.split("\n").filter((tag) => tag.trim() !== "");
    if (tags.length > 0) {
      await runner.run("docker", ["image", "rm", ...tags]);
    }
  });
}
