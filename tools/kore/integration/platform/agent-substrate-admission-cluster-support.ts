import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { expect } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const image =
  "rancher/k3s:v1.37.2-k3s1@sha256:21ea6e0fac4e3930c2ce8aa40ddd41a8b18cb3e9a0222c030dc005e7e88c4332";

function kubectlIn(cluster: string) {
  return (args: string[], input?: unknown) =>
    new Promise<{ code: number; output: string }>((resolve) => {
      const child = spawn("docker", [
        "exec",
        "-i",
        cluster,
        "kubectl",
        ...args,
      ]);
      let output = "";
      child.stdout.on("data", (chunk) => (output += chunk));
      child.stderr.on("data", (chunk) => (output += chunk));
      child.on("close", (code) => resolve({ code: code ?? 1, output }));
      child.stdin.end(
        typeof input === "string" ? input : JSON.stringify(input),
      );
    });
}

function eventuallyIn(cluster: string) {
  return async (what: string, check: () => Promise<boolean>) => {
    for (let attempt = 0; attempt < 180; attempt++) {
      if (await check()) {
        return;
      }
      await sleep(1000);
    }
    const log = await run("docker", ["logs", "--tail", "40", cluster]);
    throw new Error(
      `${what} did not happen in 180 s. Correct the cause that the API server log names, then run the test again. The log ends with:\n${log.stderr}`,
    );
  };
}

export function object(kind: string, name: string, namespace?: string) {
  return { apiVersion: "v1", kind, metadata: { name, namespace } };
}

export function substrateCluster() {
  const cluster = `kore-substrate-admission-${randomBytes(4).toString("hex")}`;
  const kubectl = kubectlIn(cluster);
  const eventually = eventuallyIn(cluster);
  return {
    kubectl,
    eventually,
    dryRun: (manifest: unknown) =>
      kubectl(["create", "--dry-run=server", "-f", "-"], manifest),
    async start(items: ReturnType<typeof object>[]) {
      await run("docker", [
        ..."run -d --memory 1500m --privileged --name".split(" "),
        cluster,
        image,
        "server",
        "--disable-agent",
        "--disable=traefik,servicelb,metrics-server,local-storage,coredns",
      ]);
      await eventually(
        "the API server",
        async () =>
          (await kubectl(["get", "serviceaccount", "default"])).code === 0,
      );
      const made = await kubectl(["apply", "-f", "-"], {
        ...object("List", "setup"),
        items,
      });
      expect(made.code, made.output).toBe(0);
      const policies = await readFile(
        join(
          await findRoot(),
          "infra/charts/platform-substrate/patches/admission.yaml",
        ),
        "utf8",
      );
      const applied = await kubectl(["apply", "-f", "-"], policies);
      expect(applied.code, applied.output).toBe(0);
    },
    async stop() {
      await run("docker", ["rm", "-f", "-v", cluster]);
    },
  };
}
