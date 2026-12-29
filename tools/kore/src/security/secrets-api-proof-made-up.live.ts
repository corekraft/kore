import {
  proofContext,
  proofService,
  proofSuborg,
  type ProofNames,
  type ServerAnswer,
} from "./secrets-api-proof.js";
import {
  openBaoKvPath,
  proofAuditPath,
  proofMadeUpName,
  proofMadeUpOtherName,
  proofNoRightName,
  proofReaderName,
  type MadeUpAnswers,
  type MadeUpInput,
  type MadeUpValues,
  type ReaderAnswer,
} from "./secrets-api-proof-made-up.js";

export type { MadeUpInput, MadeUpValues };
import {
  expectOk,
  type ProofCluster,
} from "./secrets-api-proof-cluster.live.js";
import { readVersion } from "./secrets-api-proof-reserved.live.js";
import { openBaoFailure, openBaoLogsNext } from "./secrets-api-proof-store.js";

interface OpenBaoCall {
  token: string;
  method: string;
  path: string;
  body?: unknown;
}

const tokenLifetime = "10m";
const readerSecretPath = `${proofService}/${proofMadeUpName}`;
const readerPath = openBaoKvPath(proofSuborg, readerSecretPath);
const otherPath = openBaoKvPath(
  proofSuborg,
  `${proofService}/${proofMadeUpOtherName}`,
);
const secretRoute = `/v1/suborgs/${proofSuborg}/secrets/${proofService}/${proofMadeUpName}`;

function openBao(
  cluster: ProofCluster,
  names: ProofNames,
  call: OpenBaoCall,
): Promise<ServerAnswer> {
  return cluster.inPod(
    {
      url: `${names.openBaoAddress}/v1/${call.path}`,
      method: call.method,
      headers: {
        "X-Vault-Token": call.token,
        "Content-Type": "application/json",
      },
      body: call.body === undefined ? null : JSON.stringify(call.body),
    },
    names.namespace,
  );
}

async function requireOpenBao(
  cluster: ProofCluster,
  names: ProofNames,
  call: OpenBaoCall,
  secrets: readonly string[],
): Promise<ServerAnswer> {
  const answer = await openBao(cluster, names, call);
  if (answer.status < 200 || answer.status > 299) {
    throw new Error(
      openBaoFailure(names, call.method, call.path, answer, secrets),
    );
  }
  return answer;
}

interface MintTokenInput {
  rootToken: string;
  policies: string[];
  displayName: string;
  secrets: readonly string[];
}

async function mintToken(
  cluster: ProofCluster,
  names: ProofNames,
  input: MintTokenInput,
): Promise<string> {
  const answer = await requireOpenBao(
    cluster,
    names,
    {
      token: input.rootToken,
      method: "POST",
      path: "auth/token/create",
      body: {
        policies: input.policies,
        no_default_policy: true,
        display_name: input.displayName,
        ttl: tokenLifetime,
      },
    },
    input.secrets,
  );
  const parsed = JSON.parse(answer.body) as {
    auth?: { client_token?: string };
  };
  if (parsed.auth?.client_token === undefined) {
    throw new Error(
      `OpenBao answered no client token for ${input.displayName}. ${openBaoLogsNext(names)}`,
    );
  }
  return parsed.auth.client_token;
}

async function readAs(
  cluster: ProofCluster,
  names: ProofNames,
  token: string,
  path: string,
  expected: string,
): Promise<ReaderAnswer> {
  const answer = await openBao(cluster, names, {
    token,
    method: "GET",
    path,
  });
  const parsed = JSON.parse(answer.body || "{}") as {
    data?: { data?: { value?: unknown } };
  };
  return {
    status: answer.status,
    equal: answer.status === 200 && parsed.data?.data?.value === expected,
  };
}

async function writeThroughApi(
  cluster: ProofCluster,
  names: ProofNames,
  writer: string,
  value: string,
): Promise<ServerAnswer> {
  return cluster.inPod(
    {
      url: names.serverAddress + secretRoute,
      method: "PUT",
      headers: {
        Authorization: `Bearer ${writer}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ value }),
    },
    names.namespace,
  );
}

async function readerPolicy(
  cluster: ProofCluster,
  names: ProofNames,
  rootToken: string,
  secrets: readonly string[],
): Promise<void> {
  await requireOpenBao(
    cluster,
    names,
    {
      token: rootToken,
      method: "PUT",
      path: `sys/policies/acl/${proofReaderName}`,
      body: { policy: `path "${readerPath}" { capabilities = ["read"] }` },
    },
    secrets,
  );
}

async function refusedReads(
  cluster: ProofCluster,
  names: ProofNames,
  tokens: { reader: string; noRight: string },
): Promise<Pick<MadeUpAnswers, "noRightRead" | "otherPathRead">> {
  const noRightRead = await openBao(cluster, names, {
    token: tokens.noRight,
    method: "GET",
    path: readerPath,
  });
  const otherPathRead = await openBao(cluster, names, {
    token: tokens.reader,
    method: "GET",
    path: otherPath,
  });
  return { noRightRead, otherPathRead };
}

async function readAuditFile(
  cluster: ProofCluster,
  names: ProofNames,
): Promise<string> {
  return expectOk(
    await cluster.kubectl([
      "-n",
      names.namespace,
      "exec",
      "deployment/openbao",
      "--",
      "cat",
      proofAuditPath,
    ]),
    `read the audit file ${proofAuditPath}`,
    `Read it by hand with kubectl --context ${proofContext} -n ${names.namespace} exec deployment/openbao -- cat ${proofAuditPath}, then run the proof again.`,
  );
}

async function refusePlainValueWrite(
  cluster: ProofCluster,
  names: ProofNames,
  input: MadeUpInput,
): Promise<
  Pick<
    MadeUpAnswers,
    "badValueWrite" | "badValueVersionBefore" | "badValueVersionAfter"
  >
> {
  const secrets = [input.first, input.second, input.refused];
  const badValueVersionBefore = await readVersion(
    cluster,
    names,
    input.rootToken,
    readerSecretPath,
    secrets,
  );
  const badValueWrite = await writeThroughApi(
    cluster,
    names,
    input.writer,
    "plain-value-for-the-refusal",
  );
  const badValueVersionAfter = await readVersion(
    cluster,
    names,
    input.rootToken,
    readerSecretPath,
    secrets,
  );
  return { badValueWrite, badValueVersionBefore, badValueVersionAfter };
}

export async function askMadeUp(
  cluster: ProofCluster,
  names: ProofNames,
  input: MadeUpInput,
): Promise<MadeUpAnswers> {
  const secrets = [
    input.rootToken,
    input.writer,
    input.first,
    input.second,
    input.refused,
  ];
  await readerPolicy(cluster, names, input.rootToken, secrets);
  const reader = await mintToken(cluster, names, {
    rootToken: input.rootToken,
    policies: [proofReaderName],
    displayName: proofReaderName,
    secrets,
  });
  const noRight = await mintToken(cluster, names, {
    rootToken: input.rootToken,
    policies: ["default"],
    displayName: proofNoRightName,
    secrets,
  });
  const writerWrites = await writeThroughApi(
    cluster,
    names,
    input.writer,
    input.first,
  );
  const badValue = await refusePlainValueWrite(cluster, names, input);
  const readerRead = await readAs(
    cluster,
    names,
    reader,
    readerPath,
    input.first,
  );
  const secondWrite = await writeThroughApi(
    cluster,
    names,
    input.writer,
    input.second,
  );
  const readerReadAfterSecond = await readAs(
    cluster,
    names,
    reader,
    readerPath,
    input.second,
  );
  const refused = await refusedReads(cluster, names, { reader, noRight });
  const auditFile = await readAuditFile(cluster, names);
  return {
    writerWrites,
    ...badValue,
    readerRead,
    secondWrite,
    readerReadAfterSecond,
    ...refused,
    auditFile,
  };
}
