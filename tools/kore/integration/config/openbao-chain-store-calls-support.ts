import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Repository } from "../../src/config/index.js";
import {
  CommandError,
  ProcessRunner,
  type Runner,
  type RunOptions,
  type RunResult,
} from "../../src/runtime/index.js";
import { auditLines as readAuditLines } from "./openbao-audit-lines-support.js";
import {
  auditPath,
  cluster,
  dockerFile,
  kubectlStub,
  localLoginPath,
  nodeImageRepository,
  registration,
  run,
} from "./openbao-chain-store-calls-environment.js";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));

function withoutKubeconfig(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env ?? process.env).filter(
      ([key]) => !key.startsWith("KUBE"),
    ),
  );
}

function planChangeLines(plan: string): string {
  return plan
    .split("\n")
    .filter(
      (line) =>
        /^\s*(#|[-+~]|Plan:|No changes)/.test(line) && !/token/i.test(line),
    )
    .map((line) => line.replace(/[A-Za-z0-9._-]{30,}/g, "<redacted>"))
    .slice(0, 60)
    .join("\n");
}

const processRunner = new ProcessRunner();
let secondPlanOutput = "";
const runner: Runner = {
  run: async (
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ): Promise<RunResult> => {
    if (command === "kubectl") {
      return kubectlStub(args, options?.input ?? "", options?.signal);
    }
    const env = withoutKubeconfig(options?.env);
    if (command === "tofu") {
      try {
        const result = await processRunner.run(
          "mise",
          ["exec", "--", "tofu", ...args],
          {
            ...options,
            cwd: repoRoot,
            env,
          },
        );
        if (args.includes("-detailed-exitcode")) {
          secondPlanOutput = planChangeLines(result.stdout);
        }
        return result;
      } catch (error) {
        if (
          args.includes("-detailed-exitcode") &&
          error instanceof CommandError
        ) {
          secondPlanOutput = planChangeLines(error.result.stdout);
        }
        throw error;
      }
    }
    return processRunner.run(command, args, { ...options, env });
  },
};

function repositoryOf(
  kubeContext: string,
  operatorLoginPath: string,
): Repository {
  return {
    root: repoRoot,
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext,
      features: { openbao: true },
      componentValues: { openbao: [operatorLoginPath] },
    },
  } as unknown as Repository;
}

async function localServerConfig(): Promise<string> {
  const values = JSON.parse(
    await readFile(join(repoRoot, localLoginPath), "utf8"),
  ) as {
    server?: { ha?: { raft?: { config?: string } } };
  };
  const config = values.server?.ha?.raft?.config ?? "";
  assert.match(
    config,
    registration,
    "the local operator login names the registration block",
  );
  assert.match(
    config,
    /seal "static"/,
    "the local operator login names the static seal",
  );
  assert.match(
    config,
    /cluster_name = "kore-local"/,
    "the local operator login names kore-local",
  );
  return config.replace(registration, "");
}

function initializePaths(config: string): string[] {
  return [
    ...config.matchAll(
      /initialize "[^"]+" \{\s+request "[^"]+" \{\s+operation = "update"\s+path = "([^"]+)"/g,
    ),
  ].map((match) => match[1] ?? "");
}

async function until<T>(
  check: () => Promise<T | undefined>,
  timeoutMs: number,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() >= deadline) {
      return undefined;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

let lastHealthAnswer = "no answer yet";

async function storeHealthy(): Promise<boolean> {
  try {
    const response = await fetch(`${cluster.address}/v1/sys/health`);
    lastHealthAnswer = `status ${response.status}`;
    return response.status === 200;
  } catch (error) {
    lastHealthAnswer = error instanceof Error ? error.message : String(error);
    return false;
  }
}

async function logLines(name: string): Promise<string> {
  const { stdout, stderr } = await run("docker", [
    "logs",
    "--tail",
    "200",
    name,
  ]).catch((error: unknown) => ({ stdout: String(error), stderr: "" }));
  return `${stdout}${stderr}`
    .split("\n")
    .map((line) => line.replace(/[A-Za-z0-9._-]{30,}/g, "<redacted>"))
    .filter((line) =>
      /error|fail|warn|panic|denied|kube|review|login|request|answer/i.test(
        line,
      ),
    )
    .slice(-40)
    .join("\n");
}

async function addressOf(name: string): Promise<string> {
  const { stdout } = await run("docker", [
    "inspect",
    "-f",
    `{{(index .NetworkSettings.Networks "${cluster.network}").IPAddress}}`,
    name,
  ]);
  return `http://${stdout.trim()}:8200`;
}

async function nodeImage(): Promise<string> {
  const { stdout } = await run("docker", [
    "images",
    "--format",
    "{{.ID}}",
    nodeImageRepository,
  ]);
  const id = stdout
    .split("\n")
    .find((line) => line.trim() !== "")
    ?.trim();
  if (id === undefined) {
    throw new Error(
      `No local image of ${nodeImageRepository} holds node for the token-review stand-in. Pull that image on the host, then run the test again.`,
    );
  }
  return id;
}

async function standinAccepts(): Promise<boolean> {
  const probe = [
    'const net = require("node:net");',
    'const socket = net.connect(443, "127.0.0.1", () => { socket.end(); process.exit(0); });',
    'socket.on("error", () => process.exit(1));',
    "setTimeout(() => process.exit(1), 2000);",
  ].join(" ");
  return run("docker", ["exec", cluster.standin, "node", "-e", probe])
    .then(() => true)
    .catch(() => false);
}

async function waitStandin(): Promise<void> {
  const accepted = await until(
    async () => ((await standinAccepts()) ? true : undefined),
    60_000,
  );
  if (accepted === undefined) {
    throw new Error(
      `The token-review stand-in did not accept a connection on 127.0.0.1:443. Its lines, without any token:\n${await logLines(cluster.standin)}`,
    );
  }
}

async function auditDenials(): Promise<string> {
  const lines = await readAuditLines(
    dockerFile,
    cluster.container,
    auditPath,
  ).catch(() => [] as string[]);
  return lines
    .map(
      (line) =>
        JSON.parse(line) as {
          type?: string;
          error?: string;
          request?: { operation?: string; path?: string };
        },
    )
    .filter(
      (entry) =>
        entry.type === "response" &&
        typeof entry.error === "string" &&
        entry.error !== "",
    )
    .map(
      (entry) =>
        `${entry.request?.operation ?? "?"} ${entry.request?.path ?? "?"} -> ${entry.error}`,
    )
    .slice(-20)
    .join("\n");
}

export {
  repoRoot,
  repositoryOf,
  runner,
  secondPlanOutput,
  localServerConfig,
  initializePaths,
  until,
  storeHealthy,
  lastHealthAnswer,
  logLines,
  addressOf,
  nodeImage,
  waitStandin,
  auditDenials,
};
