import { randomBytes } from "node:crypto";
import { join } from "node:path";
import {
  hostRoot,
  withEnvironmentLock,
  type Runner,
} from "../runtime/index.js";
import { lanesProofDownRun } from "./down-run.js";
import { newRunName, runNamePattern } from "./run-name.js";

const compose = "docker-cli-plugin-docker-compose";
const project = "lanes-proof";
const image = "kore-lanes-proof";
const url = "http://127.0.0.1:18080/health";
const identityUrl = "http://127.0.0.1:18081";
const healthTries = 60;
const notReady = [7, 22, 28, 52, 56];
const notReached = [7, 28, 52, 56];
const httpRefusal = 22;
const buildLockWaitMs = 60 * 60_000;
export const lanesProofJdbcUrl = `jdbc:${"postgresql"}://db:5432/lanes`;

export interface LanesProofScope {
  root: string;
  runner: Runner;
  pause?: (ms: number) => Promise<void>;
  withLock?: <T>(operation: () => Promise<T>) => Promise<T>;
  withBuildLock?: <T>(operation: () => Promise<T>) => Promise<T>;
  announce?: (line: string) => void;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const checkoutPath = "tools/kore/src/lanes-proof";
const workingDirLabel = "com.docker.compose.project.working_dir";

const hostBuildLock = <T>(operation: () => Promise<T>) =>
  withEnvironmentLock(hostRoot(), project, operation, {
    waitMs: buildLockWaitMs,
  });

const runsBesideThePlainRun = async (runner: Runner) => {
  const listed = await runner.run("docker", [
    "ps",
    "--all",
    "--format",
    `{{.Label "com.docker.compose.project"}}`,
  ]);
  const names = listed.stdout.split("\n").filter((name) => name.startsWith(`${project}-`));
  return [...new Set(names)];
};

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
  return await withLock(() => startLanes(scope, false));
}

export async function lanesProofUpBeside(scope: LanesProofScope) {
  return await startLanes(scope, true);
}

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

async function publishedAddress(
  run: (args: string[]) => Promise<{ stdout: string }>,
  service: string,
  port: number,
  hint: string,
) {
  const answer = await run(["port", service, String(port)]).catch((error: unknown) => {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(`No port of ${service} is published: ${cause}. ${hint}`);
  });
  const published = answer.stdout.trim();
  const found = /:(\d+)$/.exec(published)?.[1];
  if (found === undefined) {
    throw new Error(
      `Compose printed "${published}" for the port of ${service}. ${hint}`,
    );
  }
  return `http://127.0.0.1:${found}`;
}

async function startLanes(scope: LanesProofScope, beside: boolean) {
  const { root, runner } = scope;
  const again = beside ? "up --beside" : "up";
  const file = join(root, "tools/kore/src/lanes-proof/compose.yaml");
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
  const tag = `${image}:${commit}`;
  const env = {
    ...process.env,
    LANES_IMAGE: tag,
    LANES_PROOF_DB_PASSWORD: randomBytes(24).toString("hex"),
    LANES_PROOF_JDBC_URL: lanesProofJdbcUrl,
    ...(beside ? { LANES_PROOF_LANES_PORT: "", LANES_PROOF_IDENTITY_PORT: "" } : {}),
  };
  const run = (args: string[]) =>
    runner.run(compose, ["-p", name, "-f", file, ...args], { env });
  let healthUrl = url;
  const healthy = async () => {
    for (let tries = 1; ; tries += 1) {
      const answered = await runner
        .run("curl", ["--fail", "--silent", "--max-time", "2", healthUrl])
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
          `${healthUrl} did not answer after ${healthTries} tries. Run \`${compose} -p ${name} -f ${file} logs lanes\` to read why Lanes stopped.`,
        );
      }
      await (scope.pause ?? sleep)(2000);
    }
  };
  const buildLock = beside ? (scope.withBuildLock ?? hostBuildLock) : <T>(operation: () => Promise<T>) => operation();
  const build = () =>
    buildLock(async () => {
      if (beside) {
        await refuseMovedCheckout(runner, root, commit);
      }
      return await runner.run(
        "./gradlew",
        ["--no-daemon", "jibDockerBuild", `-Djib.to.image=${tag}`],
        { cwd: join(root, "apps/lanes"), env, timeoutMs: 30 * 60_000 },
      );
    });
  const services: [string, () => Promise<unknown>][] = [
    ["the database start", () => run(["up", "-d", "--wait", "db"])],
    ["the identity start", () => run(["up", "-d", "--wait", "identity"])],
    ["the GitHub mock start", () => run(["up", "-d", "--wait", "github"])],
  ];
  const rest: [string, () => Promise<unknown>][] = [
    ["the migration", () => run(["run", "--rm", "migrate"])],
    ["the Lanes start", () => run(["up", "-d", "--wait", "lanes"])],
    ...(beside
      ? [[
          "the Lanes address",
          async () => {
            const address = await publishedAddress(
              run,
              "lanes",
              8080,
              `Run \`${compose} -p ${name} -f ${file} ps\` to read the ports.`,
            );
            healthUrl = `${address}/health`;
          },
        ] as [string, () => Promise<unknown>]]
      : []),
    ["the health check", healthy],
  ];
  const buildStep: [string, () => Promise<unknown>][] = [["the image build", build]];
  const steps = beside
    ? [...services, ...buildStep, ...rest]
    : [
        ["the clean start", () => run(["down", "--volumes", "--remove-orphans"])] as [string, () => Promise<unknown>],
        ...buildStep,
        ...services,
        ...rest,
      ];
  for (const [label, step] of steps) {
    await step().catch((error: unknown) => {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(
        `lanes-proof up stopped at ${label}: ${cause}. Read the logs with \`${compose} -p ${name} -f ${file} logs\`, correct the cause above, then run \`kore lanes-proof ${again}\` again${beside ? `, which starts a new run. To remove this run, run \`kore lanes-proof down ${name}\`` : "; up starts clean"}.`,
      );
    });
  }
  return beside
    ? { run: name, commit, image: tag, url: healthUrl }
    : { commit, image: tag, url };
}

export async function lanesProofDown(scope: LanesProofScope) {
  const { root, runner } = scope;
  const file = join(root, "tools/kore/src/lanes-proof/compose.yaml");
  const commit = (
    await runner.run("git", ["rev-parse", "HEAD"], { cwd: root })
  ).stdout.trim();
  await refuseOtherRuns(runner, root, commit);
  const args = ["-p", project, "-f", file];
  await runner.run(compose, [...args, "down", "--volumes", "--remove-orphans"]);
  const withLock =
    scope.withLock ??
    (<T>(operation: () => Promise<T>) =>
      withEnvironmentLock(hostRoot(), project, operation));
  await withLock(async () => {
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

export async function lanesProofToken({
  root,
  runner,
  run,
  scopes,
  user,
}: {
  root?: string | undefined;
  runner: Runner;
  run?: string | undefined;
  scopes: string | undefined;
  user?: string | undefined;
}): Promise<string> {
  if (scopes === undefined || scopes.trim() === "") {
    throw new Error(
      "No scopes were given. Run `kore lanes-proof token --scopes read` to get a token that holds the scope read.",
    );
  }
  const address =
    run === undefined
      ? identityUrl
      : await publishedAddress(
          (args) =>
            runner.run(compose, [
              "-p",
              run,
              "-f",
              join(root ?? "", "tools/kore/src/lanes-proof/compose.yaml"),
              ...args,
            ]),
          "identity",
          8081,
          `The run ${run} is not up. Start a run with \`kore lanes-proof up --beside\`, then pass the name it prints after --run.`,
        );
  const query = new URLSearchParams({ scope: scopes, ...(user ? { user } : {}) });
  try {
    const answered = await runner.run("curl", [
      "--fail-with-body",
      "--silent",
      "--show-error",
      "--max-time",
      "2",
      `${address}/token?${query}`,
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
        `The identity mock did not answer at ${address}: ${cause}. ${run === undefined ? "Run `kore lanes-proof up` first" : `Check that the run ${run} is up, or start a run with \`kore lanes-proof up --beside\``}, then run this command again.`,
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
    const flag = input.parsed?.flags.get("beside");
    if (flag !== undefined && flag !== true) {
      throw new Error(
        `--beside takes no value, but it got "${flag}". Put --beside after up with no word after it: \`kore lanes-proof up --beside\`.`,
      );
    }
    const beside = flag === true;
    const started = beside
      ? await lanesProofUpBeside(scope)
      : await lanesProofUp(scope);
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
    const run = flags?.get("run");
    if (run !== undefined && (typeof run !== "string" || !runNamePattern.test(run))) {
      throw new Error(
        "--run takes a run name such as lanes-proof-<12 hex>-<6 hex>. Run `kore lanes-proof up --beside` to start a run, then pass the name it prints after --run.",
      );
    }
    const scopes = flags?.get("scopes");
    const user = flags?.get("user");
    const token = await lanesProofToken({
      root: input.repository.root,
      runner: input.runner,
      run: typeof run === "string" ? run : undefined,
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
