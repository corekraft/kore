import { join } from "node:path";
import {
  proofAudience,
  proofContext,
  proofIssuer,
  proofNamespace,
  proofOtherGroup,
  proofReservedPath,
  proofSecretName,
  proofService,
  proofSuborg,
  proofWriterGroup,
  serverValues,
  signProofToken,
  type ProofAnswers,
  type ProofKeys,
  type ProofNames,
} from "./secrets-api-proof.js";
import {
  buildImage,
  reportDeploymentDiagnosis,
  type ProofState,
} from "./secrets-api-proof-diagnose.live.js";

export { buildImage };
export type { ProofState };
import { breakBodyAndList } from "./secrets-api-proof-broken.live.js";
import {
  namespaceObject,
  openBaoSeedRequest,
  openBaoSetupRequests,
  proofManifests,
  serveScript,
} from "./secrets-api-proof-objects.js";
import {
  expectOk,
  redactValues,
  type ProofCluster,
  type ProofFiles,
} from "./secrets-api-proof-cluster.live.js";
import {
  askReservedDelete,
  askWriteGate,
  type ProofCall,
} from "./secrets-api-proof-reserved.live.js";
import {
  askMadeUp,
  type MadeUpValues,
} from "./secrets-api-proof-made-up.live.js";

export interface ServerInstall {
  files: ProofFiles;
  root: string;
  runDir: string;
  values: readonly string[];
  report?: (line: string) => void;
}

export interface ProvisionInput {
  keys: ProofKeys;
  rootToken: string;
  report: (line: string) => void;
  values: readonly string[];
}

const tokenLifetimeSeconds = 600;

export async function provision(
  cluster: ProofCluster,
  names: ProofNames,
  input: ProvisionInput,
  state: ProofState,
): Promise<void> {
  expectOk(
    await cluster.kubectl(
      ["create", "-f", "-"],
      JSON.stringify(namespaceObject(names)),
    ),
    `create the namespace ${names.namespace}`,
    `Check that the cluster answers with kubectl --context ${proofContext} cluster-info, then run the proof again.`,
  );
  state.namespace = true;
  state.binding = true;
  const list = {
    apiVersion: "v1",
    kind: "List",
    items: proofManifests(names, {
      rootToken: input.rootToken,
      jwksDocument: input.keys.jwks,
      serveScript,
    }),
  };
  expectOk(
    await cluster.kubectl(["create", "-f", "-"], JSON.stringify(list)),
    "create the proof objects",
    `Read the objects that the proof made with kubectl --context ${proofContext} -n ${names.namespace} get all, fix the cause above, then run the proof again.`,
  );
  for (const deployment of ["openbao", "proof-client"]) {
    const target = `deployment/${deployment}`;
    const result = await cluster.kubectl([
      "-n",
      names.namespace,
      "rollout",
      "status",
      target,
      "--timeout=300s",
    ]);
    if (result.code !== 0) {
      await reportDeploymentDiagnosis(
        cluster,
        names,
        deployment,
        input.report,
        input.values,
      );
      expectOk(
        result,
        `wait for ${target}`,
        `Check it with kubectl --context ${proofContext} -n ${names.namespace} describe ${target}, then run the proof again.`,
      );
    }
  }
}

export async function configureOpenBao(
  cluster: ProofCluster,
  names: ProofNames,
  rootToken: string,
  seeded: string,
  policy: string,
): Promise<void> {
  const requests = [
    ...openBaoSetupRequests(names, { policy }),
    openBaoSeedRequest(seeded),
    openBaoSeedRequest(seeded, proofReservedPath),
  ];
  for (const request of requests) {
    const answer = await cluster.inPod({
      url: names.openBaoAddress + request.path,
      method: request.method,
      headers: {
        "X-Vault-Token": rootToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request.body),
    });
    if (answer.status < 200 || answer.status > 299) {
      throw new Error(
        `OpenBao answered ${answer.status} to ${request.method} ${request.path}. Check its logs with kubectl --context ${proofContext} -n ${names.namespace} logs deployment/openbao, then run the proof again.`,
      );
    }
  }
}

export async function installServer(
  cluster: ProofCluster,
  names: ProofNames,
  install: ServerInstall,
): Promise<void> {
  const valuesPath = join(install.runDir, "values.json");
  await install.files.write(
    valuesPath,
    JSON.stringify(serverValues(names), null, 2),
  );
  const result = await cluster.run("helm", [
    "upgrade",
    "--install",
    "secrets-api",
    join(install.root, "apps/secrets-api/charts/workload"),
    "--namespace",
    proofNamespace,
    "--kube-context",
    proofContext,
    "--values",
    valuesPath,
    "--wait",
    "--timeout",
    "5m",
  ]);
  if (result.code === 0) {
    return;
  }
  await reportDeploymentDiagnosis(
    cluster,
    names,
    "secrets-api",
    install.report ?? (() => {}),
    install.values,
  );
  const state = await cluster.serverState(install.values);
  expectOk(
    {
      code: result.code,
      stdout: redactValues(result.stdout, install.values),
      stderr: redactValues(result.stderr, install.values),
    },
    "install the secrets API chart",
    `${state} Fix the cause above, then run the proof again.`,
  );
}

function serverCall(cluster: ProofCluster, names: ProofNames): ProofCall {
  return (method, path, bearer, body, ifMatch) =>
    cluster.inPod({
      url: names.serverAddress + path,
      method,
      headers: {
        ...(bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` }),
        ...(ifMatch === undefined ? {} : { "If-Match": ifMatch }),
        "Content-Type": "application/json",
      },
      body: body === undefined ? null : JSON.stringify(body),
    });
}

async function serverLogs(
  cluster: ProofCluster,
  names: ProofNames,
): Promise<string> {
  return expectOk(
    await cluster.kubectl([
      "-n",
      names.namespace,
      "logs",
      "deployment/secrets-api",
    ]),
    "read the server log",
    `Read the log with kubectl --context ${proofContext} -n ${names.namespace} logs deployment/secrets-api, then run the proof again.`,
  );
}

export async function askServer(
  cluster: ProofCluster,
  names: ProofNames,
  keys: ProofKeys,
  rootToken: string,
  values: MadeUpValues,
): Promise<ProofAnswers> {
  const expiresAt = Math.floor(Date.now() / 1000) + tokenLifetimeSeconds;
  const tokenOf = (group: string) =>
    signProofToken(keys, {
      issuer: proofIssuer,
      audience: proofAudience,
      groups: [group],
      expiresAt,
    });
  const writer = tokenOf(proofWriterGroup);
  const other = tokenOf(proofOtherGroup);
  const call = serverCall(cluster, names);
  const secrets = `/v1/suborgs/${proofSuborg}/secrets`;
  const secret = `${secrets}/${proofService}/${proofSecretName}`;
  const list = await call("GET", secrets, writer);
  const noToken = await call("GET", secrets);
  const wrongSuborg = await call("GET", secrets, other);
  const writeGate = await askWriteGate({
    cluster,
    names,
    call,
    writer,
    rootToken,
    secret,
    value: values.refused,
  });
  const afterBrokenBody = await breakBodyAndList(
    cluster,
    names,
    { writer, secret, secrets },
    call,
  );
  const reserved = await askReservedDelete(
    cluster,
    names,
    call,
    writer,
    rootToken,
  );
  const logs = await serverLogs(cluster, names);
  const madeUp = await askMadeUp(cluster, names, {
    ...values,
    rootToken,
    writer,
  });
  return {
    list,
    noToken,
    wrongSuborg,
    ...writeGate,
    afterBrokenBody,
    ...reserved,
    logs,
    ...madeUp,
  };
}
