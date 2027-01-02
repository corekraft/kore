import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import { runNamePattern } from "./run-name.js";

const compose = "docker-cli-plugin-docker-compose";

export async function lanesProofDownRun(
  { root, runner }: { root: string; runner: Runner },
  name: string,
) {
  if (!runNamePattern.test(name)) {
    throw new Error(
      `No run named "${name}". A run name starts with lanes-proof-, then the first twelve characters of the commit, a hyphen and six hex digits, like lanes-proof-3f9a1c2d4e5f-a1b2c3. lanes-proof alone is the project of the plain run that \`kore lanes-proof up\` starts: to stop that run, run \`kore lanes-proof down\` with no name. Otherwise run \`kore lanes-proof down <run name>\` with a run name.`,
    );
  }
  const file = join(root, "tools/kore/src/lanes-proof/compose.yaml");
  await runner.run(compose, [
    "-p",
    name,
    "-f",
    file,
    "down",
    "--volumes",
    "--remove-orphans",
  ]);
}
