import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after as cleanup } from "node:test";
import { promisify } from "node:util";
import { loadRepository } from "../config/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  withAbsoluteChart,
} from "../platform/index.js";
import { ProcessRunner } from "../runtime/index.js";
import { ensureArgocdRegistryTrust } from "./argocd-registry-trust.js";

const run = promisify(execFile);
const context = process.env["KORE_TRUST_PROOF_CONTEXT"];
const live = process.env["KORE_RUN_LIVE"] === "1" && context !== undefined;
const entryHost = "10.43.0.50";
const entryPem =
  "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n";
const registryNamespace = "kore-registry";
const argocdNamespace = "argocd";
const templatePath = "templates/argocd-configs/argocd-tls-certs-cm.yaml";

const onThrowaway = (name: string) =>
  `namespace ${name} exists in ${context}; this test runs only on a throwaway cluster`;

function kubectlWithStdin(args: string[], input: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("kubectl", ["--context", context ?? "", ...args], {
      stdio: ["pipe", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(`kubectl ${args.join(" ")} exited ${code}: ${stderr}`),
        );
      }
    });
    child.stdin.end(input);
  });
}

async function kubectl(args: string[]): Promise<string> {
  const { stdout } = await run("kubectl", [
    "--context",
    context ?? "",
    ...args,
  ]);
  return stdout;
}

async function namespaceExists(name: string): Promise<boolean> {
  const stdout = await kubectl([
    "get",
    "namespace",
    name,
    "--ignore-not-found",
    "--output=name",
  ]);
  return stdout.trim() !== "";
}

async function helm(args: string[]): Promise<void> {
  await run("helm", [...args, "--kube-context", context ?? ""]);
}

async function renderChartTemplate(): Promise<string> {
  const repository = await loadRepository("nonprod");
  const component = repository.catalog.components.find(
    (c) => c.name === "argocd",
  );
  assert.ok(component, "the catalog has no argocd component");
  const args = [
    ...withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    "--show-only",
    templatePath,
  ];
  const { stdout } = await run("helm", args, {
    maxBuffer: 64 * 1024 * 1024,
    ...envOption(helmEnv(repository, component)),
  });
  return stdout;
}

async function writeProbeChart(
  directory: string,
  version: string,
  template: string,
): Promise<string> {
  await mkdir(join(directory, "templates"), { recursive: true });
  await writeFile(
    join(directory, "Chart.yaml"),
    `apiVersion: v2\nname: argocd-trust-probe\nversion: ${version}\n`,
  );
  await writeFile(
    join(directory, "templates", "argocd-tls-certs-cm.yaml"),
    template,
  );
  return directory;
}

async function readConfigMap(): Promise<{
  data: Record<string, string> | undefined;
  managers: string[];
}> {
  const stdout = await kubectl([
    "--namespace",
    argocdNamespace,
    "get",
    "configmap",
    "argocd-tls-certs-cm",
    "--output=json",
    "--show-managed-fields",
  ]);
  const object = JSON.parse(stdout) as {
    data?: Record<string, string>;
    metadata?: { managedFields?: { manager?: string }[] };
  };
  return {
    data: object.data,
    managers: (object.metadata?.managedFields ?? []).map(
      (field) => field.manager ?? "",
    ),
  };
}

async function seedRegistryCa(): Promise<void> {
  await kubectlWithStdin(
    ["apply", "--filename=-"],
    JSON.stringify({
      apiVersion: "v1",
      kind: "Namespace",
      metadata: { name: registryNamespace },
    }),
  );
  await kubectlWithStdin(
    ["apply", "--filename=-"],
    JSON.stringify({
      apiVersion: "v1",
      kind: "Secret",
      metadata: { name: "oci-registry-tls", namespace: registryNamespace },
      data: { "ca.crt": Buffer.from(entryPem).toString("base64") },
    }),
  );
}

async function kubeContextRepository() {
  const repository = await loadRepository("nonprod");
  return {
    ...repository,
    environment: { ...repository.environment, kubeContext: context ?? "" },
  };
}

test(
  "a Helm run of the Argo CD chart keeps the entry that kore applies through ensureArgocdRegistryTrust",
  {
    skip: live
      ? false
      : "set KORE_RUN_LIVE=1 and KORE_TRUST_PROOF_CONTEXT to a throwaway cluster",
  },
  async () => {
    assert.equal(
      await namespaceExists(registryNamespace),
      false,
      onThrowaway(registryNamespace),
    );
    assert.equal(
      await namespaceExists(argocdNamespace),
      false,
      onThrowaway(argocdNamespace),
    );
    const work = await mkdtemp(join(tmpdir(), "kore-trust-probe-"));
    cleanup(async () => {
      await helm(["uninstall", "argocd", "--namespace", argocdNamespace]).catch(
        () => undefined,
      );
      await kubectl([
        "delete",
        "namespace",
        argocdNamespace,
        "--ignore-not-found",
        "--wait=false",
      ]).catch(() => undefined);
      await kubectl([
        "delete",
        "namespace",
        registryNamespace,
        "--ignore-not-found",
        "--wait=false",
      ]).catch(() => undefined);
      await rm(work, { force: true, recursive: true });
    });

    const template = await renderChartTemplate();
    const chart = await writeProbeChart(join(work, "v1"), "0.1.0", template);
    await seedRegistryCa();
    await helm([
      "install",
      "argocd",
      chart,
      "--namespace",
      argocdNamespace,
      "--create-namespace",
    ]);

    await ensureArgocdRegistryTrust(
      await kubeContextRepository(),
      new ProcessRunner(),
    );
    const applied = await readConfigMap();
    assert.deepEqual(applied.data, { [entryHost]: entryPem });
    assert.ok(applied.managers.includes("kore-argocd-registry-trust"));

    await helm(["upgrade", "argocd", chart, "--namespace", argocdNamespace]);
    assert.deepEqual((await readConfigMap()).data, { [entryHost]: entryPem });

    const changedTemplate = template.replace(
      "metadata:\n",
      'metadata:\n  annotations:\n    probe-revision: "2"\n',
    );
    const changed = await writeProbeChart(
      join(work, "v2"),
      "0.1.1",
      changedTemplate,
    );
    await helm(["upgrade", "argocd", changed, "--namespace", argocdNamespace]);
    assert.deepEqual((await readConfigMap()).data, { [entryHost]: entryPem });
  },
);
