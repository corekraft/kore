import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

const commonValues = "infra/environments/common/values/openbao.yaml";
const vpsValues = "infra/environments/vps/values/openbao.yaml";
const timeoutMs = 180_000;
const statWrapper =
  'sh -ec "$1"; code=$?; stat -c "%u:%g %a" /seal/static-seal.key; exit $code';

interface InitContainer {
  name: string;
  command: string[];
  args: string[];
}

interface ImageRef {
  registry: string;
  repository: string;
  tag: string;
}

interface Outcome {
  exitCode: number;
  stdout: string;
  stderr: string;
}

type Step = "place" | "leftover";

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, "utf8")) as T;
}

async function runInitContainer(
  image: string,
  init: InitContainer,
  keyDir: string,
  seal: string,
  script: string,
): Promise<Outcome> {
  const [shell] = init.command;
  assert.ok(shell, "the init container has a command");
  try {
    const { stdout, stderr } = await run("docker", [
      "run",
      "--rm",
      "--network",
      "none",
      "--read-only",
      "--user",
      "0",
      "--cap-drop",
      "ALL",
      "--cap-add",
      "CHOWN",
      "--security-opt",
      "no-new-privileges",
      "--volume",
      `${seal}:/seal`,
      "--volume",
      `${keyDir}:/seal-host:ro`,
      "--entrypoint",
      shell,
      image,
      "-c",
      statWrapper,
      "sh",
      script,
    ]);
    return { exitCode: 0, stdout, stderr };
  } catch (error) {
    const failed = error as {
      code?: unknown;
      stdout?: string;
      stderr?: string;
    };
    if (typeof failed.code !== "number") {
      throw error;
    }
    return {
      exitCode: failed.code,
      stdout: failed.stdout ?? "",
      stderr: failed.stderr ?? "",
    };
  }
}

const cases: [label: string, steps: Step[]][] = [
  ["run as the vps values run it", ["place"]],
  ["run twice on the same /seal", ["place", "place"]],
  ["run over a leftover 0400 copy that root owns", ["leftover", "place"]],
];

test.runIf(process.env["KORE_CHECK_OPENBAO_SEAL_INIT"] === "1").each(cases)(
  "the place-seal-key init container, %s, leaves the seal key owned by 100:1000 with mode 0400",
  async (_label, steps) => {
    const root = await findRoot();
    const common = await readJson<{ server: { image: ImageRef } }>(
      join(root, commonValues),
    );
    const vps = await readJson<{
      server: { extraInitContainers: InitContainer[] };
    }>(join(root, vpsValues));
    const init = vps.server.extraInitContainers.find(
      ({ name }) => name === "place-seal-key",
    );
    assert.ok(init, "the vps values declare the place-seal-key init container");
    const [placeScript] = init.args;
    assert.ok(placeScript, "the place-seal-key init container has a script");
    const scripts: Record<Step, string> = {
      place: placeScript,
      leftover:
        "cp /seal-host/static-seal.key /seal/static-seal.key && chmod 0400 /seal/static-seal.key",
    };
    const { registry, repository, tag } = common.server.image;
    const image = `${registry}/${repository}:${tag}`;

    const scratch = join(root, ".kore", "tmp");
    await mkdir(scratch, { recursive: true });
    const keyDir = await mkdtemp(join(scratch, "seal-init-"));
    const seal = basename(keyDir);
    try {
      await chmod(keyDir, 0o755);
      const keyFile = join(keyDir, "static-seal.key");
      await writeFile(keyFile, `${["made", "up", "seal", "key"].join("-")}\n`);
      await chmod(keyFile, 0o644);

      let outcome: Outcome | undefined;
      for (const step of steps) {
        outcome = await runInitContainer(
          image,
          init,
          keyDir,
          seal,
          scripts[step],
        );
        assert.equal(
          outcome.exitCode,
          0,
          `the ${step} step exits 0; its stderr: ${outcome.stderr}`,
        );
      }
      assert.ok(outcome, "at least one step runs");
      const [owner, mode] = outcome.stdout.trim().split(" ");
      assert.equal(owner, "100:1000", "the server user owns the seal key");
      assert.equal(mode, "400", "the seal key has mode 0400");
    } finally {
      await rm(keyDir, { recursive: true, force: true });
      await run("docker", ["volume", "rm", "--force", seal]);
    }
  },
  timeoutMs,
);
