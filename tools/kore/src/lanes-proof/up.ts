import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";

const composeBinary = "docker-cli-plugin-docker-compose";
const project = "lanes-proof";
const imageName = "kore-lanes-proof";
const port = 18080;
const buildTimeoutMs = 30 * 60_000;

export interface LanesProofScope {
  root: string;
  runner: Runner;
}

export interface LanesProofStarted {
  commit: string;
  image: string;
  url: string;
}

function composeFile(root: string): string {
  return join(root, "tools/kore/src/lanes-proof/compose.yaml");
}

export async function lanesProofUp(
  scope: LanesProofScope & { port: number },
): Promise<LanesProofStarted> {
  const { root, runner } = scope;
  const commit = (
    await runner.run("git", ["rev-parse", "HEAD"], { cwd: root })
  ).stdout.trim();
  const image = `${imageName}:${commit}`;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    LANES_IMAGE: image,
    LANES_PROOF_DB_PASSWORD: randomBytes(24).toString("hex"),
    LANES_PROOF_PORT: String(scope.port),
  };
  const compose = (args: string[]) =>
    runner.run(
      composeBinary,
      ["-p", project, "-f", composeFile(root), ...args],
      { env },
    );
  const steps: [string, () => Promise<unknown>][] = [
    [
      "the image build",
      () =>
        runner.run(
          "./gradlew",
          ["--no-daemon", "jibDockerBuild", `-Djib.to.image=${image}`],
          { cwd: join(root, "apps/lanes"), env, timeoutMs: buildTimeoutMs },
        ),
    ],
    ["the database start", () => compose(["up", "-d", "--wait", "db"])],
    ["the migration", () => compose(["run", "--rm", "migrate"])],
    ["the Lanes start", () => compose(["up", "-d", "--wait", "lanes"])],
  ];
  for (const [label, step] of steps) {
    try {
      await step();
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(
        `lanes-proof up stopped at ${label}: ${cause}. Run \`kore lanes-proof down\` to remove what this run made, correct the cause above, then run \`kore lanes-proof up\` again.`,
      );
    }
  }
  return { commit, image, url: `http://127.0.0.1:${scope.port}/health` };
}

export async function lanesProofDown(scope: LanesProofScope): Promise<void> {
  const { root, runner } = scope;
  await runner.run(composeBinary, [
    "-p",
    project,
    "-f",
    composeFile(root),
    "down",
    "--volumes",
    "--remove-orphans",
  ]);
  const listed = await runner.run("docker", [
    "image",
    "ls",
    "--quiet",
    "--filter",
    `reference=${imageName}`,
  ]);
  const ids = listed.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (ids.length > 0) {
    await runner.run("docker", ["image", "rm", "--force", ...ids]);
  }
}

export async function lanesProofCommand(input: {
  action: string | undefined;
  root: string;
  runner: Runner;
}): Promise<number> {
  const scope = { root: input.root, runner: input.runner };
  if (input.action === "up") {
    const started = await lanesProofUp({ ...scope, port });
    process.stdout.write(`${JSON.stringify(started, null, 2)}\n`);
    return 0;
  }
  if (input.action === "down") {
    await lanesProofDown(scope);
    return 0;
  }
  throw new Error(
    `No action named "${input.action ?? ""}". Run \`kore lanes-proof up\` or \`kore lanes-proof down\`.`,
  );
}
