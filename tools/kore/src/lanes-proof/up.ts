import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { RunResult, Runner } from "../runtime/index.js";
import { refuseOtherRuns } from "./other-runs.js";
import { publishedAddress } from "./ports.js";
import { newRunName } from "./run-name.js";
import {
  compose,
  composeFile,
  healthTries,
  hostBuildLock,
  hostLock,
  image,
  notReady,
  project,
  url,
  type LanesProofScope,
} from "./settings.js";

export const lanesProofJdbcUrl = `jdbc:${"postgresql"}://db:5432/lanes`;

type Run = (args: string[]) => Promise<RunResult>;
type Step = [string, () => Promise<unknown>];
type Health = { healthUrl: string };

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const gitOutput = async (runner: Runner, root: string, args: string[]) => (await runner.run("git", args, { cwd: root })).stdout.trim();

async function refuseMovedCheckout(runner: Runner, root: string, commit: string) {
  const head = await gitOutput(runner, root, ["rev-parse", "HEAD"]);
  if (head !== commit) {
    throw new Error(
      `HEAD is ${head}, not ${commit}, because the checkout changed while up waited for the build lock. Check out ${commit}, then run \`kore lanes-proof up --beside\` again.`,
    );
  }
  const status = await gitOutput(runner, root, ["status", "--porcelain"]);
  if (status !== "") {
    throw new Error(
      `the checkout has changes made while up waited for the build lock: ${status.split("\n").join(", ")}. Commit or undo them, then run \`kore lanes-proof up --beside\` again.`,
    );
  }
}

export async function lanesProofUp(scope: LanesProofScope) {
  const withLock = scope.withLock ?? hostLock;
  return await withLock(() => startLanes(scope, false));
}

export async function lanesProofUpBeside(scope: LanesProofScope) {
  return await startLanes(scope, true);
}

async function startLanes(scope: LanesProofScope, beside: boolean) {
  const plan = await planStart(scope, beside);
  const env = startEnvironment(plan);
  const run: Run = (args) =>
    scope.runner.run(compose, ["-p", plan.name, "-f", plan.file, ...args], { env });
  const health: Health = { healthUrl: url };
  const steps = beside
    ? [
        ...serviceSteps(run),
        buildStep(scope, plan, env),
        ...finishSteps(scope, plan, run, health),
      ]
    : [
        ["the clean start", () => run(["down", "--volumes", "--remove-orphans"])] as Step,
        buildStep(scope, plan, env),
        ...serviceSteps(run),
        ...finishSteps(scope, plan, run, health),
      ];
  await runSteps(steps, plan);
  return beside
    ? { run: plan.name, commit: plan.commit, image: plan.tag, url: health.healthUrl }
    : { commit: plan.commit, image: plan.tag, url: health.healthUrl };
}

interface StartPlan {
  beside: boolean;
  again: string;
  name: string;
  commit: string;
  tag: string;
  file: string;
}

async function planStart(scope: LanesProofScope, beside: boolean): Promise<StartPlan> {
  const { root, runner } = scope;
  const again = beside ? "up --beside" : "up";
  const file = composeFile(root);
  const dirty = await gitOutput(runner, root, ["status", "--porcelain"]);
  if (dirty !== "") {
    throw new Error(
      `lanes-proof up needs a clean checkout: ${dirty.split("\n").join(", ")} differ from HEAD. Commit them, then run \`kore lanes-proof ${again}\` again.`,
    );
  }
  const commit = await gitOutput(runner, root, ["rev-parse", "HEAD"]);
  if (!beside) {
    await refuseOtherRuns(runner, root, commit);
  }
  const name = beside ? newRunName(commit) : project;
  if (beside) {
    (scope.announce ?? ((line: string) => process.stderr.write(`${line}\n`)))(
      `Run ${name} starts. To stop it, run \`kore lanes-proof down ${name}\`.`,
    );
  }
  return { beside, again, name, commit, tag: `${image}:${commit}`, file };
}

function startEnvironment(plan: StartPlan) {
  return {
    ...process.env,
    LANES_IMAGE: plan.tag,
    LANES_PROOF_DB_PASSWORD: randomBytes(24).toString("hex"),
    LANES_PROOF_JDBC_URL: lanesProofJdbcUrl,
    ...(plan.beside ? { LANES_PROOF_LANES_PORT: "", LANES_PROOF_IDENTITY_PORT: "" } : {}),
  };
}

function buildStep(scope: LanesProofScope, plan: StartPlan, env: ReturnType<typeof startEnvironment>): Step {
  const { root, runner } = scope;
  const lock = plan.beside ? (scope.withBuildLock ?? hostBuildLock) : <T>(operation: () => Promise<T>) => operation();
  return ["the image build", () =>
    lock(async () => {
      if (plan.beside) {
        await refuseMovedCheckout(runner, root, plan.commit);
      }
      return await runner.run(
        "./gradlew",
        ["--no-daemon", "jibDockerBuild", `-Djib.to.image=${plan.tag}`],
        { cwd: join(root, "apps/lanes"), env, timeoutMs: 30 * 60_000 },
      );
    }),
  ];
}

function serviceSteps(run: Run): Step[] {
  return [
    ["the database start", () => run(["up", "-d", "--wait", "db"])],
    ["the identity start", () => run(["up", "-d", "--wait", "identity"])],
    ["the GitHub mock start", () => run(["up", "-d", "--wait", "github"])],
  ];
}

function finishSteps(scope: LanesProofScope, plan: StartPlan, run: Run, health: Health): Step[] {
  const address: Step[] = plan.beside
    ? [[
        "the Lanes address",
        async () => {
          const found = await publishedAddress(
            run,
            "lanes",
            8080,
            `Run \`${compose} -p ${plan.name} -f ${plan.file} ps\` to read the ports.`,
          );
          health.healthUrl = `${found}/health`;
        },
      ]]
    : [];
  return [
    ["the migration", () => run(["run", "--rm", "migrate"])],
    ["the Lanes start", () => run(["up", "-d", "--wait", "lanes"])],
    ...address,
    ["the health check", () => untilHealthy(scope, plan, health)],
  ];
}

async function untilHealthy(scope: LanesProofScope, plan: StartPlan, health: Health) {
  for (let tries = 1; ; tries += 1) {
    const answered = await scope.runner
      .run("curl", ["--fail", "--silent", "--max-time", "2", health.healthUrl])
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
        `${health.healthUrl} did not answer after ${healthTries} tries. Run \`${compose} -p ${plan.name} -f ${plan.file} logs lanes\` to read why Lanes stopped.`,
      );
    }
    await (scope.pause ?? sleep)(2000);
  }
}

async function runSteps(steps: Step[], plan: StartPlan) {
  for (const [label, step] of steps) {
    await step().catch((error: unknown) => {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(
        `lanes-proof up stopped at ${label}: ${cause}. Read the logs with \`${compose} -p ${plan.name} -f ${plan.file} logs\`, correct the cause above, then run \`kore lanes-proof ${plan.again}\` again${plan.beside ? `, which starts a new run. To remove this run, run \`kore lanes-proof down ${plan.name}\`` : "; up starts clean"}.`,
      );
    });
  }
}
