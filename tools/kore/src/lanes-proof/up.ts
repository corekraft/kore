import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import { writeExample, type ExampleChange } from "./example.js";
import { refuseOtherRuns } from "./other-runs.js";
import {
  compose,
  healthTries,
  hostLock,
  image,
  notReady,
  project,
  url,
  type LanesProofScope,
} from "./settings.js";

export const lanesProofJdbcUrl = `jdbc:${"postgresql"}://db:5432/lanes`;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function lanesProofUp(scope: LanesProofScope) {
  const withLock = scope.withLock ?? hostLock;
  return await withLock(() => startLanes(scope));
}

const gitOutput = async (runner: Runner, root: string, args: string[]) => (await runner.run("git", args, { cwd: root })).stdout.trim();

const rerunCommand = (example: ExampleChange[] | undefined) =>
  example === undefined ? "kore lanes-proof up" : "kore lanes-proof up --example";

async function startLanes(scope: LanesProofScope) {
  const { root, runner } = scope;
  const file = join(root, "tools/kore/src/lanes-proof/compose.yaml");
  const dirty = await gitOutput(runner, root, ["status", "--porcelain"]);
  if (dirty !== "") {
    throw new Error(
      `lanes-proof up needs a clean checkout: ${dirty.split("\n").join(", ")} differ from HEAD. Commit them, then run \`${rerunCommand(scope.example)}\` again.`,
    );
  }
  const commit = await gitOutput(runner, root, ["rev-parse", "HEAD"]);
  await refuseOtherRuns(runner, root, commit);
  const tag = `${image}:${commit}`;
  const env = {
    ...process.env,
    LANES_IMAGE: tag,
    LANES_PROOF_DB_PASSWORD: randomBytes(24).toString("hex"),
    LANES_PROOF_JDBC_URL: lanesProofJdbcUrl,
  };
  const run = (args: string[]) =>
    runner.run(compose, ["-p", project, "-f", file, ...args], { env });
  const healthy = async () => {
    for (let tries = 1; ; tries += 1) {
      const answered = await runner
        .run("curl", ["--fail", "--silent", "--max-time", "2", url])
        .then(
          () => true,
          (error: { result?: { code: number } }) =>
            notReady.includes(error.result?.code ?? 0)
              ? false
              : Promise.reject(error),
        );
      if (answered) {
        return;
      }
      if (tries === healthTries) {
        throw new Error(
          `${url} did not answer after ${healthTries} tries. Run \`${compose} -p ${project} -f ${file} logs lanes\` to read why Lanes stopped.`,
        );
      }
      await (scope.pause ?? sleep)(2000);
    }
  };
  const steps: [string, () => Promise<unknown>][] = [
    ["the clean start", () => run(["down", "--volumes", "--remove-orphans"])],
    [
      "the image build",
      () =>
        runner.run(
          "./gradlew",
          ["--no-daemon", "jibDockerBuild", `-Djib.to.image=${tag}`],
          { cwd: join(root, "apps/lanes"), env, timeoutMs: 30 * 60_000 },
        ),
    ],
    ["the database start", () => run(["up", "-d", "--wait", "db"])],
    ["the identity start", () => run(["up", "-d", "--wait", "identity"])],
    ["the GitHub mock start", () => run(["up", "-d", "--wait", "github"])],
    [scope.example === undefined ? "the migration" : "the migration and the example", () => run(["run", "--rm", "migrate"]).then(() => writeExample(run, scope.example, new Date().toISOString()))],
    ["the Lanes start", () => run(["up", "-d", "--wait", "lanes"])],
    ["the health check", healthy],
  ];
  for (const [label, step] of steps) {
    await step().catch((error: unknown) => {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(
        `lanes-proof up stopped at ${label}: ${cause}. Read the logs with \`${compose} -p ${project} -f ${file} logs\`, correct the cause above, then run \`${rerunCommand(scope.example)}\` again; up starts clean.`,
      );
    });
  }
  return { commit, image: tag, url };
}
