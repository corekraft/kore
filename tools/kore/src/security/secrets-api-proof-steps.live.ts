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
  type BrokenBodyAnswers,
  type ProofAnswers,
  type ProofKeys,
  type ProofNames,
  type ServerAnswer,
} from "./secrets-api-proof.js";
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
  type ProofCall,
} from "./secrets-api-proof-reserved.live.js";
export { proofSealKeyId } from "./secrets-api-proof-seal.live.js";

export interface ProofState {
  namespace: boolean;
  binding: boolean;
  hostImage: boolean;
  nodeImage: boolean;
}

export interface ServerInstall {
  files: ProofFiles;
  root: string;
  runDir: string;
  values: readonly string[];
  sealKeyId: string;
}

const tokenLifetimeSeconds = 600;

export async function buildImage(
  cluster: ProofCluster,
  root: string,
  names: ProofNames,
  state: ProofState,
): Promise<void> {
  expectOk(
    await cluster.run(
      "docker",
      [
        "build",
        "--file",
        "apps/secrets-api/Dockerfile",
        "--tag",
        names.image,
        ".",
      ],
      { cwd: root },
    ),
    "docker build of the secrets API image from apps/secrets-api/Dockerfile",
    `Build the image by hand with docker build --file apps/secrets-api/Dockerfile from ${root}, fix the cause above, then run the proof again.`,
  );
  state.hostImage = true;
  expectOk(
    await cluster.run("k3d", [
      "image",
      "import",
      names.image,
      "--cluster",
      "kore-local",
    ]),
    "load the secrets API image into kore-local",
    `Check that the cluster answers with kubectl --context ${proofContext} cluster-info, then run the proof again.`,
  );
  state.nodeImage = true;
}

export async function provision(
  cluster: ProofCluster,
  names: ProofNames,
  keys: ProofKeys,
  rootToken: string,
  state: ProofState,
): Promise<void> {
  state.namespace = true;
  expectOk(
    await cluster.kubectl(
      ["create", "-f", "-"],
      JSON.stringify(namespaceObject(names)),
    ),
    `create the namespace ${names.namespace}`,
    `Check that the cluster answers with kubectl --context ${proofContext} cluster-info, then run the proof again.`,
  );
  state.binding = true;
  const list = {
    apiVersion: "v1",
    kind: "List",
    items: proofManifests(names, {
      rootToken,
      jwksDocument: keys.jwks,
      serveScript,
    }),
  };
  expectOk(
    await cluster.kubectl(["create", "-f", "-"], JSON.stringify(list)),
    "create the proof objects",
    `Read the objects that the proof made with kubectl --context ${proofContext} -n ${names.namespace} get all, fix the cause above, then run the proof again.`,
  );
  for (const target of ["deployment/openbao", "deployment/proof-client"]) {
    expectOk(
      await cluster.kubectl([
        "-n",
        names.namespace,
        "rollout",
        "status",
        target,
        "--timeout=300s",
      ]),
      `wait for ${target}`,
      `Check it with kubectl --context ${proofContext} -n ${names.namespace} describe ${target}, then run the proof again.`,
    );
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
    JSON.stringify(serverValues(names, install.sealKeyId), null, 2),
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

export async function askServer(
  cluster: ProofCluster,
  names: ProofNames,
  keys: ProofKeys,
  refused: string,
  rootToken: string,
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
  const writeGate = await call("PUT", secret, writer, { value: refused });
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
  const logs = expectOk(
    await cluster.kubectl([
      "-n",
      names.namespace,
      "logs",
      "deployment/secrets-api",
    ]),
    "read the server log",
    `Read the log with kubectl --context ${proofContext} -n ${names.namespace} logs deployment/secrets-api, then run the proof again.`,
  );
  return {
    list,
    noToken,
    wrongSuborg,
    writeGate,
    afterBrokenBody,
    ...reserved,
    logs,
  };
}

async function breakBodyAndList(
  cluster: ProofCluster,
  names: ProofNames,
  paths: { writer: string; secret: string; secrets: string },
  call: (
    method: string,
    path: string,
    bearer?: string,
  ) => Promise<ServerAnswer>,
): Promise<BrokenBodyAnswers> {
  const restartsBefore = await cluster.serverRestarts();
  await cluster.breakBodyInPod({
    url: names.serverAddress + paths.secret,
    method: "PUT",
    headers: {
      Authorization: `Bearer ${paths.writer}`,
      "Content-Type": "application/json",
    },
    declaredBytes: 1024,
    partialBody: '{"value":"',
  });
  const list = await call("GET", paths.secrets, paths.writer);
  const restartsAfter = await cluster.serverRestarts();
  return { list, restartsBefore, restartsAfter };
}
