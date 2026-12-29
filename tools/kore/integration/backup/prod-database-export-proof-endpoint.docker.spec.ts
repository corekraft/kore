import { spawn } from "node:child_process";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  containsMarker,
  copyContainers,
  createFixture,
  destroyFixture,
  docker,
  dockerLog,
  type Fixture,
  newRunDir,
  removeCopiesOf,
  runProof,
  scriptCopy,
  type Outcome,
} from "./prod-database-export-proof-support.js";

const minute = 300_000;
const enabled = process.env["KORE_CHECK_PROD_DATABASE_EXPORT_PROOF"] === "1";
const localSocket = process.env["DOCKER_HOST"]?.startsWith("unix://")
  ? process.env["DOCKER_HOST"]
  : "unix:///var/run/docker.sock";
const remoteContext = "kore-proof-ssh";

let fixture: Fixture;

function cleanGitEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

async function waitUntil(
  condition: () => Promise<boolean>,
  timeoutMs: number,
  describe: () => Promise<string>,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) {
      throw new Error(
        `the restore did not start in time. ${await describe()} Next: check the docker log and the stderr named above, that Docker answers, then run the spec again.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

async function stopMidRestore(
  runDir: string,
  copy: string,
  signal: NodeJS.Signals,
): Promise<Outcome> {
  const child = spawn("bash", [copy, fixture.identity, "run"], {
    cwd: runDir,
    detached: true,
    env: {
      ...cleanGitEnv(),
      PATH: `${fixture.bin}:${process.env["PATH"] ?? ""}`,
      PROOF_RECIPIENT: fixture.recipient,
      DOCKER_LOG: join(runDir, "docker.log"),
      KORE_REAL_NODE: process.execPath,
      DOCKER_HOST: localSocket,
      SLOW_RESTORE: "1",
    },
  });
  if (child.pid === undefined) {
    throw new Error("the run did not start. Next: run the spec again.");
  }
  const group = child.pid;
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  let exited = false;
  const closed = new Promise<number | null>((resolve) =>
    child.on("close", (code) => {
      exited = true;
      resolve(code);
    }),
  );
  try {
    await waitUntil(
      async () => (await dockerLog(runDir)).includes("--single-transaction"),
      minute,
      async () =>
        `The docker log at ${join(runDir, "docker.log")} says: ${(await dockerLog(runDir)).trim() || "nothing"}. The run's stderr says: ${stderr.trim() || "nothing"}.`,
    );
    process.kill(-group, signal);
    const code = await closed;
    return { code: code ?? 1, stdout, stderr };
  } finally {
    if (!exited) {
      process.kill(-group, "SIGKILL");
    }
  }
}

test.runIf(enabled)(
  "refuses a DOCKER_HOST with tcp before it reads prod, and names only the scheme",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(
      fixture,
      copy,
      runDir,
      { DOCKER_HOST: "tcp://192.0.2.20:2375" },
      [fixture.identity, "check"],
    );

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: DOCKER_HOST uses a remote endpoint \(scheme tcp\), not a local unix socket\. Next: /,
    );
    expect(outcome.stdout).not.toContain("192.0.2.20");
    expect(outcome.stdout).not.toContain("check passed");
  },
  minute,
);

test.runIf(enabled)(
  "refuses a DOCKER_HOST with ssh, and names no user and no host",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(
      fixture,
      copy,
      runDir,
      { DOCKER_HOST: "ssh://proof@192.0.2.21" },
      [fixture.identity, "check"],
    );

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: DOCKER_HOST uses a remote endpoint \(scheme ssh\), not a local unix socket\. Next: /,
    );
    expect(outcome.stdout).not.toContain("proof@");
    expect(outcome.stdout).not.toContain("192.0.2.21");
  },
  minute,
);

test.runIf(enabled)(
  "refuses an active docker context with ssh, and names no user and no host",
  async () => {
    await docker(["context", "rm", "-f", remoteContext]);
    await docker([
      "context",
      "create",
      remoteContext,
      "--docker",
      "host=ssh://proof@192.0.2.22",
    ]);
    try {
      const runDir = await newRunDir(fixture);
      const copy = await scriptCopy(fixture, runDir);
      const outcome = await runProof(
        fixture,
        copy,
        runDir,
        { DOCKER_HOST: "", DOCKER_CONTEXT: remoteContext },
        [fixture.identity, "check"],
      );

      expect(outcome.code).toBe(1);
      expect(outcome.stdout).toMatch(
        /STOP: the active docker context uses a remote endpoint \(scheme ssh\), not a local unix socket\. Next: /,
      );
      expect(outcome.stdout).not.toContain("proof@");
      expect(outcome.stdout).not.toContain("192.0.2.22");
    } finally {
      await docker(["context", "rm", "-f", remoteContext]);
    }
  },
  minute,
);

test.runIf(enabled)(
  "accepts the local unix socket and prints no part of its path",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(
      fixture,
      copy,
      runDir,
      { DOCKER_HOST: localSocket },
      [fixture.identity, "check"],
    );
    const output = outcome.stdout + outcome.stderr;
    const path = localSocket.replace(/^unix:\/\//, "");
    const parts = [path, ...path.split("/").filter((part) => part !== "")];

    expect(outcome.code).toBe(0);
    expect(outcome.stdout).toContain("docker endpoint: local unix socket\n");
    expect(outcome.stdout).toContain("check passed");
    for (const part of parts) {
      expect(output).not.toContain(part);
    }
  },
  minute,
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  test.runIf(enabled)(
    `leaves no copy container and no row data after a ${signal} during the restore`,
    async () => {
      const runDir = await newRunDir(fixture);
      const copy = await scriptCopy(fixture, runDir);
      try {
        const outcome = await stopMidRestore(runDir, copy, signal);

        expect(outcome.code).not.toBe(0);
        expect(await containsMarker(runDir, outcome)).toBe(false);
        expect(await copyContainers()).toBe("");
      } finally {
        await removeCopiesOf(runDir);
      }
    },
    minute,
  );
}

beforeAll(async () => {
  if (enabled) {
    fixture = await createFixture();
  }
}, minute);

afterAll(async () => {
  if (enabled) {
    await destroyFixture(fixture);
  }
}, minute);
