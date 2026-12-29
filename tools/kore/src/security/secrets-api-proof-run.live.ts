import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import {
  checkProofAnswers,
  failedCheckNames,
  mintProofKeys,
  proofContext,
  proofDeployments,
  proofMadeUpReadPath,
  proofNames,
  proofNodeContainer,
  renderSuborgPolicy,
  reportMadeUp,
  proofSuborg,
  type ProofCheck,
  type ProofNames,
} from "./secrets-api-proof.js";
import {
  ProofCluster,
  expectOk,
  type ProofFiles,
} from "./secrets-api-proof-cluster.live.js";
import { preflight } from "./secrets-api-proof-preflight.live.js";
import {
  askServer,
  buildImage,
  configureOpenBao,
  installServer,
  provision,
  type ProofState,
} from "./secrets-api-proof-steps.live.js";
import { waitForOpenBao } from "./secrets-api-proof-wait.live.js";

export interface ProofRunOptions {
  runner: Runner;
  root: string;
  files: ProofFiles;
  report: (line: string) => void;
  runId?: string;
  signal?: AbortSignal;
}

export interface ProofRunResult {
  runId: string;
  ok: boolean;
  checks: ProofCheck[];
}

const madeUp = (label: string): string =>
  `made-up-${label}-${randomBytes(8).toString("hex")}`;

async function prove(
  options: ProofRunOptions,
  names: ProofNames,
  runDir: string,
  cluster: ProofCluster,
  state: ProofState,
): Promise<ProofRunResult> {
  await buildImage(cluster, options.root, names, state);
  const keys = mintProofKeys(`proof-${names.runId}`);
  const rootToken = madeUp("root");
  const seeded = madeUp("seeded");
  const refused = madeUp("refused");
  const [first, second] = [madeUp("value"), madeUp("second")];
  const template = await options.files.read(
    join(
      options.root,
      "infra/tofu/stacks/secrets-api/secrets-api-policy.hcl.tftpl",
    ),
  );
  const policy = renderSuborgPolicy(template, proofSuborg);
  const input = { keys, rootToken, report: options.report };
  const values = [rootToken, seeded, refused, first, second];
  await provision(cluster, names, { ...input, values }, state);
  await waitForOpenBao(cluster, names, options.report);
  await configureOpenBao(cluster, names, rootToken, seeded, policy);
  await installServer(cluster, names, {
    files: options.files,
    root: options.root,
    runDir,
    values,
    report: options.report,
  });
  const answers = await askServer(cluster, names, keys, rootToken, {
    refused,
    first,
    second,
  });
  reportMadeUp(options.report, answers, proofMadeUpReadPath);
  const checks = checkProofAnswers(answers, [seeded, refused, first, second]);
  const ok = failedCheckNames(checks).length === 0;
  for (const check of checks) {
    options.report(`${check.holds ? "holds" : "FAILS"}: ${check.name}`);
  }
  await options.files.write(
    join(options.root, ".kore/report", `secrets-api-proof-${names.runId}.json`),
    `${JSON.stringify({ runId: names.runId, ok, checks }, null, 2)}\n`,
  );
  return { runId: names.runId, ok, checks };
}

async function confirmGone(
  cluster: ProofCluster,
  kind: string,
  name: string,
): Promise<void> {
  const read = await cluster.kubectl(["get", kind, name, "-o", "name"]);
  if (read.code === 0) {
    throw new Error(
      `${kind} ${name} still exists after its delete. Delete it by hand with kubectl --context ${proofContext} delete ${kind} ${name}, then run the proof again.`,
    );
  }
  if (!/NotFound/.test(read.stderr)) {
    expectOk(
      read,
      `read back ${kind} ${name}`,
      `Read it by hand with kubectl --context ${proofContext} get ${kind} ${name}, then run the proof again.`,
    );
  }
}

type Attempt = (
  label: string,
  action: () => Promise<unknown>,
  done?: string,
) => Promise<void>;

function attemptInto(leftover: string[], report: (line: string) => void) {
  return async (
    label: string,
    action: () => Promise<unknown>,
    done = `removed ${label}`,
  ) => {
    try {
      await action();
      report(done);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      leftover.push(`${label}: ${reason}`);
    }
  };
}

async function removeCluster(
  cluster: ProofCluster,
  names: ProofNames,
  state: ProofState,
  attempt: Attempt,
): Promise<void> {
  if (state.namespace) {
    for (const name of proofDeployments) {
      await attempt(`deployment ${name}`, async () => {
        expectOk(
          await cluster.kubectl([
            "-n",
            names.namespace,
            "delete",
            "deployment",
            name,
            "--ignore-not-found",
            "--wait=true",
            "--timeout=300s",
            "--cascade=foreground",
          ]),
          `delete the deployment ${name}`,
          `Check the deployment with kubectl --context ${proofContext} -n ${names.namespace} get deployment ${name}, then run the proof again.`,
        );
      });
    }
    await attempt(
      `pods in namespace ${names.namespace}`,
      async () => {
        const pods = expectOk(
          await cluster.kubectl([
            "-n",
            names.namespace,
            "get",
            "pods",
            "-o",
            "name",
          ]),
          `read the pods in namespace ${names.namespace}`,
          `Read the pods with kubectl --context ${proofContext} -n ${names.namespace} get pods, then run the proof again.`,
        ).trim();
        if (pods !== "") {
          throw new Error(
            `A pod still runs in the namespace ${names.namespace}: ${pods}. The proof keeps the namespace. Ask the lead to check what stays in it, then run the proof again.`,
          );
        }
      },
      `checked that no pod runs in namespace ${names.namespace}`,
    );
  }
  if (state.binding) {
    await attempt(`cluster role binding ${names.binding}`, async () => {
      expectOk(
        await cluster.kubectl([
          "delete",
          "clusterrolebinding",
          names.binding,
          "--ignore-not-found",
        ]),
        `delete the cluster role binding ${names.binding}`,
        `Delete it by hand with kubectl --context ${proofContext} delete clusterrolebinding ${names.binding}, then run the proof again.`,
      );
      await confirmGone(cluster, "clusterrolebinding", names.binding);
    });
  }
}

async function removeImages(
  cluster: ProofCluster,
  names: ProofNames,
  state: ProofState,
  attempt: Attempt,
): Promise<void> {
  if (state.hostImage) {
    await attempt(`host image ${names.image}`, async () => {
      expectOk(
        await cluster.run("docker", ["image", "rm", names.image]),
        `remove the host image ${names.image}`,
        `Remove it by hand with docker image rm ${names.image}, then run the proof again.`,
      );
    });
  }
  if (state.nodeImage) {
    await attempt(`node image ${names.image}`, async () => {
      expectOk(
        await cluster.run("docker", [
          "exec",
          proofNodeContainer,
          "ctr",
          "--namespace",
          "k8s.io",
          "images",
          "rm",
          `docker.io/${names.image}`,
        ]),
        `remove the node image ${names.image}`,
        `Remove it by hand from the containerd of ${proofNodeContainer}, then run the proof again.`,
      );
    });
  }
}

async function teardown(
  cluster: ProofCluster,
  options: ProofRunOptions,
  names: ProofNames,
  runDir: string,
  state: ProofState,
): Promise<string[]> {
  const leftover: string[] = [];
  const attempt = attemptInto(leftover, options.report);
  await removeCluster(cluster, names, state, attempt);
  if (state.namespace) {
    options.report(`kept namespace ${names.namespace}`);
  }
  await removeImages(cluster, names, state, attempt);
  await attempt(`run folder ${runDir}`, () => options.files.removeDir(runDir));
  return leftover;
}

export async function runSecretsApiProof(
  options: ProofRunOptions,
): Promise<ProofRunResult> {
  const names = proofNames(options.runId ?? randomBytes(6).toString("hex"));
  const runDir = join(
    options.root,
    ".kore/report",
    `secrets-api-proof-${names.runId}`,
  );
  const cluster = new ProofCluster(options.runner, options.signal);
  const state: ProofState = {
    namespace: false,
    binding: false,
    hostImage: false,
    nodeImage: false,
  };
  await preflight(cluster, names, {
    root: options.root,
    files: options.files,
  });
  let outcome: ProofRunResult | Error;
  try {
    outcome = await prove(options, names, runDir, cluster, state);
  } catch (error) {
    outcome = error instanceof Error ? error : new Error(String(error));
  }
  const leftover = await teardown(
    new ProofCluster(options.runner),
    options,
    names,
    runDir,
    state,
  );
  if (outcome instanceof Error) {
    throw new Error(
      leftover.length === 0
        ? outcome.message
        : `${outcome.message} The cleanup also failed: ${leftover.join("; ")}`,
    );
  }
  if (leftover.length > 0) {
    throw new Error(
      `The proof ran, but its cleanup failed: ${leftover.join("; ")}. Ask the lead to check what is left, then run the proof again.`,
    );
  }
  return outcome;
}
