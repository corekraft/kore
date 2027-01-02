import { randomBytes } from "node:crypto";
import { join } from "node:path";
import {
  hostRoot,
  withEnvironmentLock,
  type Runner,
} from "../runtime/index.js";
import { exampleStep, loadExample, type ExampleChange } from "./example.js";
import { lanesProofDownRun } from "./down-run.js";

const compose = "docker-cli-plugin-docker-compose";
const project = "lanes-proof";
const image = "kore-lanes-proof";
const url = "http://127.0.0.1:18080/health";
const identityUrl = "http://127.0.0.1:18081";
const healthTries = 60;
const notReady = [7, 22, 28, 52, 56];
const notReached = [7, 28, 52, 56];
const httpRefusal = 22;
export const lanesProofJdbcUrl = `jdbc:${"postgresql"}://db:5432/lanes`;

export interface LanesProofScope {
  root: string;
  runner: Runner;
  pause?: (ms: number) => Promise<void>;
  withLock?: <T>(operation: () => Promise<T>) => Promise<T>;
  example?: ExampleChange[] | undefined;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const checkoutPath = "tools/kore/src/lanes-proof";
const workingDirLabel = "com.docker.compose.project.working_dir";

async function refuseOtherRuns(runner: Runner, root: string, commit: string) {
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

export async function lanesProofUp(scope: LanesProofScope) {
  const withLock =
    scope.withLock ??
    (<T>(operation: () => Promise<T>) =>
      withEnvironmentLock(hostRoot(), project, operation));
  return await withLock(() => startLanes(scope));
}

const gitOutput = async (runner: Runner, root: string, args: string[]) => (await runner.run("git", args, { cwd: root })).stdout.trim();

const composeRun = (runner: Runner, file: string, env: NodeJS.ProcessEnv) =>
  (args: string[], options: { input?: string } = {}) =>
    runner.run(compose, ["-p", project, "-f", file, ...args], { env, ...options });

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
  const run = composeRun(runner, file, env);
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
    ["the migration", () => run(["run", "--rm", "migrate"])],
    ...exampleStep(run, scope.example, new Date().toISOString()),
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

export async function lanesProofDown({ root, runner }: LanesProofScope) {
  const file = join(root, "tools/kore/src/lanes-proof/compose.yaml");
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

export async function lanesProofToken({
  runner,
  scopes,
  user,
}: {
  runner: Runner;
  scopes: string | undefined;
  user?: string | undefined;
}): Promise<string> {
  if (scopes === undefined || scopes.trim() === "") {
    throw new Error(
      "No scopes were given. Run `kore lanes-proof token --scopes read` to get a token that holds the scope read.",
    );
  }
  const query = new URLSearchParams({ scope: scopes, ...(user ? { user } : {}) });
  try {
    const answered = await runner.run("curl", [
      "--fail-with-body",
      "--silent",
      "--show-error",
      "--max-time",
      "2",
      `${identityUrl}/token?${query}`,
    ]);
    return answered.stdout.trim();
  } catch (error) {
    const failed = error as { result?: { code: number; stdout: string } };
    if (failed.result?.code === httpRefusal) {
      throw new Error(failed.result.stdout.trim());
    }
    if (failed.result !== undefined && notReached.includes(failed.result.code)) {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(
        `The identity mock did not answer at ${identityUrl}: ${cause}. Run \`kore lanes-proof up\` first, then run this command again.`,
      );
    }
    throw error;
  }
}

export async function lanesProofCommand(input: {
  action: string | undefined;
  repository: { root: string };
  runner: Runner;
  parsed?: { positional: string[]; flags: Map<string, string | boolean> };
}): Promise<number> {
  const scope = { root: input.repository.root, runner: input.runner };
  if (input.action === "up") {
    const example = input.parsed?.flags.has("example")
      ? await loadExample(scope.root)
      : undefined;
    const started = await lanesProofUp({ ...scope, example });
    process.stdout.write(`${JSON.stringify(started, null, 2)}\n`);
    return 0;
  }
  if (input.action === "down") {
    const name = input.parsed?.positional[0];
    if (name !== undefined) {
      await lanesProofDownRun(scope, name);
    } else {
      await lanesProofDown(scope);
    }
    return 0;
  }
  if (input.action === "token") {
    const flags = input.parsed?.flags;
    const scopes = flags?.get("scopes");
    const user = flags?.get("user");
    const token = await lanesProofToken({
      runner: input.runner,
      scopes: typeof scopes === "string" ? scopes : undefined,
      user: typeof user === "string" ? user : undefined,
    });
    process.stdout.write(`${token}\n`);
    return 0;
  }
  throw new Error(
    `No action named "${input.action ?? ""}". Run \`kore lanes-proof up\`, \`kore lanes-proof down\` or \`kore lanes-proof token\`.`,
  );
}
