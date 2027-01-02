import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { withEnvironmentLock, type Runner } from "../runtime/index.js";
import { newRunName, runNamePattern } from "./run-name.js";

const compose = "docker-cli-plugin-docker-compose";
const image = "kore-lanes-proof";
const healthTries = 60;
const notReady = [7, 22, 28, 52, 56];
export const lanesProofJdbcUrl = `jdbc:${"postgresql"}://db:5432/lanes`;

export interface LanesProofScope {
  root: string;
  runner: Runner;
  pause?: (ms: number) => Promise<void>;
  withBuildLock?: <T>(operation: () => Promise<T>) => Promise<T>;
  announce?: (line: string) => void;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const buildLockWaitMs = 60 * 60_000;
const checkoutBuildLock =
  (root: string) =>
  <T>(operation: () => Promise<T>) =>
    withEnvironmentLock(root, "lanes-proof-build", operation, {
      waitMs: buildLockWaitMs,
    });

async function refuseMovedCheckout(
  runner: Runner,
  root: string,
  commit: string,
) {
  const git = async (args: string[]) =>
    (await runner.run("git", args, { cwd: root })).stdout.trim();
  const head = await git(["rev-parse", "HEAD"]);
  if (head !== commit) {
    throw new Error(
      `HEAD is ${head}, not ${commit}, because the checkout changed while up waited for the build lock. Check out ${commit}, or run \`kore lanes-proof up\` again.`,
    );
  }
  const status = await git(["status", "--porcelain"]);
  if (status !== "") {
    throw new Error(
      `the checkout has changes made while up waited for the build lock: ${status.split("\n").join(", ")}. Commit or undo them, then run \`kore lanes-proof up\` again.`,
    );
  }
}

async function publishedAddress(
  run: (args: string[]) => Promise<{ stdout: string }>,
  hint: string,
) {
  const published = (await run(["port", "lanes", "8080"])).stdout.trim();
  const port = /:(\d+)$/.exec(published)?.[1];
  if (port === undefined) {
    throw new Error(
      `Compose printed "${published}" for the port of lanes. ${hint}`,
    );
  }
  return `http://127.0.0.1:${port}/health`;
}

async function untilHealthy(scope: LanesProofScope, url: string, logs: string) {
  for (let tries = 1; ; tries += 1) {
    const answered = await scope.runner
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
        `${url} did not answer after ${healthTries} tries. Run \`${logs}\` to read why Lanes stopped.`,
      );
    }
    await (scope.pause ?? sleep)(2000);
  }
}

export async function lanesProofUp(scope: LanesProofScope) {
  const { root, runner } = scope;
  const file = join(root, "tools/kore/src/lanes-proof/compose.yaml");
  const git = async (args: string[]) =>
    (await runner.run("git", args, { cwd: root })).stdout.trim();
  const dirty = await git(["status", "--porcelain"]);
  if (dirty !== "") {
    throw new Error(
      `lanes-proof up needs a clean checkout: ${dirty.split("\n").join(", ")} differ from HEAD. Commit them, then run \`kore lanes-proof up\` again.`,
    );
  }
  const commit = await git(["rev-parse", "HEAD"]);
  const name = newRunName(commit);
  (scope.announce ?? ((line: string) => process.stderr.write(`${line}\n`)))(
    `Run ${name} starts. To stop it, run \`kore lanes-proof down ${name}\`.`,
  );
  const tag = `${image}:${commit}`;
  const env = {
    ...process.env,
    LANES_IMAGE: tag,
    LANES_PROOF_DB_PASSWORD: randomBytes(24).toString("hex"),
    LANES_PROOF_JDBC_URL: lanesProofJdbcUrl,
  };
  const run = (args: string[]) =>
    runner.run(compose, ["-p", name, "-f", file, ...args], { env });
  let url = "";
  const steps: [string, () => Promise<unknown>][] = [
    [
      "the image build",
      () =>
        (scope.withBuildLock ?? checkoutBuildLock(root))(async () => {
          await refuseMovedCheckout(runner, root, commit);
          return runner.run(
            "./gradlew",
            ["--no-daemon", "jibDockerBuild", `-Djib.to.image=${tag}`],
            { cwd: join(root, "apps/lanes"), env, timeoutMs: 30 * 60_000 },
          );
        }),
    ],
    ["the database start", () => run(["up", "-d", "--wait", "db"])],
    ["the migration", () => run(["run", "--rm", "migrate"])],
    ["the Lanes start", () => run(["up", "-d", "--wait", "lanes"])],
    [
      "the Lanes address",
      async () => {
        url = await publishedAddress(
          run,
          `Run \`${compose} -p ${name} -f ${file} ps\` to read the ports.`,
        );
      },
    ],
    [
      "the health check",
      () =>
        untilHealthy(scope, url, `${compose} -p ${name} -f ${file} logs lanes`),
    ],
  ];
  for (const [label, step] of steps) {
    await step().catch((error: unknown) => {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(
        `lanes-proof up stopped at ${label}: ${cause}. Read the logs with \`${compose} -p ${name} -f ${file} logs\`, correct the cause above, then run \`kore lanes-proof up\` again, which starts a new run. To remove this run, run \`kore lanes-proof down ${name}\`.`,
      );
    });
  }
  return { run: name, commit, image: tag, url };
}

export async function lanesProofDown(
  { root, runner }: Pick<LanesProofScope, "root" | "runner">,
  name: string | undefined,
) {
  if (name === undefined || !runNamePattern.test(name)) {
    throw new Error(
      `No run named "${name ?? ""}". A run name is printed by \`kore lanes-proof up\`, and it starts with lanes-proof-. Run \`kore lanes-proof down <run name>\` with that name.`,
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

export async function lanesProofCommand(input: {
  action: string | undefined;
  parsed: { positional: string[] };
  repository: { root: string };
  runner: Runner;
}): Promise<number> {
  const scope = { root: input.repository.root, runner: input.runner };
  if (input.action === "up") {
    const started = await lanesProofUp(scope);
    process.stdout.write(`${JSON.stringify(started, null, 2)}\n`);
    return 0;
  }
  if (input.action === "down") {
    await lanesProofDown(scope, input.parsed.positional[0]);
    return 0;
  }
  throw new Error(
    `No action named "${input.action ?? ""}". Run \`kore lanes-proof up\` or \`kore lanes-proof down <run name>\`.`,
  );
}
