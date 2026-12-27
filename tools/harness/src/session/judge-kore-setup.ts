import { join } from "node:path";
import { KORE_CLI, koreBuildRefusal } from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { describeFailure } from "./describe-failure.js";

export async function judgeKoreSetup(
  deps: CliDeps,
  role: string | undefined,
  checkout: string,
): Promise<string | undefined> {
  if (role !== "judge") {
    return undefined;
  }
  if ((await koreBuildRefusal(deps.runner, checkout, KORE_CLI)) === undefined) {
    return undefined;
  }
  const kore = join(checkout, "tools", "kore");
  if (!(await deps.fs.exists(join(kore, "node_modules")))) {
    const install = await deps.runner.run("npm", ["ci"], { cwd: kore });
    if (install.code !== 0) {
      return `npm ci failed in tools/kore of the judge's checkout ${checkout}: ${describeFailure(install)}. Run \`npm ci\` in tools/kore to see the install error, then spawn the judge again.`;
    }
  }
  const build = await deps.runner.run("npm", ["run", "build", "--silent"], {
    cwd: kore,
  });
  return build.code === 0
    ? undefined
    : `Building the kore CLI failed in ${checkout}: ${describeFailure(build)}. Run \`npm run build\` in tools/kore to see the compile error, then spawn the judge again. Until the kore CLI is built, the judge's hostname claim check refuses every claim change.`;
}
