import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  askServer,
  checkProofAnswers,
  configureOpenBaoWith,
  failedCheckNames,
  mintProofKeys,
  proofAudience,
  proofAuditDevice,
  proofAuditPath,
  proofIssuer,
  proofNames,
  proofSuborg,
  proofWriterGroup,
  renderSuborgPolicy,
  signProofToken,
  type ProofAnswers,
  type ProofKeys,
} from "../../src/security/index.js";
import {
  madeUpValue,
  startKubernetesStandIn,
  startScratchStore,
  startSecretsApi,
  type ApiServer,
  type KubernetesStandIn,
  type ScratchStore,
} from "./secrets-api-proof-store-support.js";
import {
  recordingTransport,
  StoreCallCluster,
  type StoreCall,
} from "./secrets-api-proof-store-cluster-support.js";
import { countAuditReads, proofReaderName } from "../../src/security/secrets-api-proof-made-up.js";
import { proofMadeUpReadPath } from "../../src/security/secrets-api-proof.js";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const runId = "0123456789ab";
const names = proofNames(runId);
const keys = mintProofKeys(`proof-store-${runId}`);
const rootToken = madeUpValue("root");
const seeded = madeUpValue("seeded");
const values = {
  refused: madeUpValue("refused"),
  first: madeUpValue("value"),
  second: madeUpValue("second"),
};
const calls: StoreCall[] = [];

const expectedCalls = [
  "POST /v1/sys/mounts/kore-suborgs",
  "POST /v1/sys/auth/kubernetes",
  "POST /v1/auth/kubernetes/config",
  "PUT /v1/sys/policies/acl/secrets-api-proof",
  "POST /v1/auth/kubernetes/role/secrets-api-proof",
  "POST /v1/kore-suborgs/data/proof/billing/api-key",
  "POST /v1/kore-suborgs/data/proof/kore-api-tokens/proof-token",
  "POST /v1/auth/kubernetes/login",
  "GET /v1/kore-suborgs/metadata/proof?list=true",
  "GET /v1/kore-suborgs/metadata/proof/billing?list=true",
  "GET /v1/kore-suborgs/metadata/proof/billing/api-key",
  "GET /v1/kore-suborgs/metadata/proof/kore-api-tokens?list=true",
  "GET /v1/kore-suborgs/metadata/proof/kore-api-tokens/proof-token",
  "GET /v1/kore-suborgs/metadata/proof/billing/api-key",
  "GET /v1/kore-suborgs/metadata/proof/billing/api-key",
  "POST /v1/auth/kubernetes/login",
  "GET /v1/kore-suborgs/metadata/proof?list=true",
  "GET /v1/kore-suborgs/metadata/proof/billing?list=true",
  "GET /v1/kore-suborgs/metadata/proof/billing/api-key",
  "GET /v1/kore-suborgs/metadata/proof/kore-api-tokens?list=true",
  "GET /v1/kore-suborgs/metadata/proof/kore-api-tokens/proof-token",
  "GET /v1/kore-suborgs/metadata/proof/kore-api-tokens/proof-token",
  "PUT /v1/sys/policies/acl/made-up-reader",
  "POST /v1/auth/token/create",
  "POST /v1/auth/token/create",
  "POST /v1/auth/kubernetes/login",
  "POST /v1/kore-suborgs/data/proof/billing/made-up-proof-value",
  "GET /v1/kore-suborgs/metadata/proof/billing/made-up-proof-value",
  "GET /v1/kore-suborgs/metadata/proof/billing/made-up-proof-value",
  "GET /v1/kore-suborgs/data/proof/billing/made-up-proof-value",
  "POST /v1/auth/kubernetes/login",
  "POST /v1/kore-suborgs/data/proof/billing/made-up-proof-value",
  "GET /v1/kore-suborgs/data/proof/billing/made-up-proof-value",
  "GET /v1/kore-suborgs/data/proof/billing/made-up-proof-value",
  "GET /v1/kore-suborgs/data/proof/billing/made-up-proof-other",
];

let store: ScratchStore | undefined;
let standIn: KubernetesStandIn | undefined;
let api: ApiServer | undefined;
let cluster: StoreCallCluster | undefined;

function readyStore(): ScratchStore {
  if (store === undefined) {
    throw new Error("The scratch store setup did not complete.");
  }
  return store;
}

function readyStandIn(): KubernetesStandIn {
  if (standIn === undefined) {
    throw new Error("The Kubernetes stand-in setup did not complete.");
  }
  return standIn;
}

function readyCluster(): StoreCallCluster {
  if (cluster === undefined) {
    throw new Error("The store call cluster setup did not complete.");
  }
  return cluster;
}

async function proofPolicy(): Promise<string> {
  const template = await readFile(
    join(root, "infra/tofu/stacks/secrets-api/secrets-api-policy.hcl.tftpl"),
    "utf8",
  );
  return renderSuborgPolicy(template, proofSuborg);
}

function reviewerToken(signingKeys: ProofKeys): string {
  return signProofToken(signingKeys, {
    issuer: proofIssuer,
    audience: proofAudience,
    groups: [proofWriterGroup],
    expiresAt: Math.floor(Date.now() / 1000) + 600,
  });
}

function expectProofChecks(answers: ProofAnswers): void {
  const checks = checkProofAnswers(answers, [
    seeded,
    values.refused,
    values.first,
    values.second,
  ]);
  expect(failedCheckNames(checks)).toEqual([]);
}

async function configureScratch(): Promise<void> {
  const scratch = readyStore();
  const stand = readyStandIn();
  await configureOpenBaoWith(
    readyCluster(),
    names,
    rootToken,
    seeded,
    {
      policy: await proofPolicy(),
      kubernetesHost: stand.url,
      kubernetesCaCert: scratch.caCert,
      tokenReviewerJwt: reviewerToken(keys),
    },
  );
}

function expectStoreCalls(): void {
  expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(
    expectedCalls,
  );
  expect(calls.some((call) => call.path.includes("/sys/audit/"))).toBe(false);
  expect(calls.filter((call) => call.status === 0 || call.status >= 500)).toEqual(
    [],
  );
}

function printStoreCalls(): void {
  calls.forEach((call, index) => {
    console.log(`${index + 1} ${call.status} ${call.method} ${call.path}`);
  });
  console.log(`Total calls: ${calls.length}`);
}

describe.runIf(process.env["KORE_CHECK_SECRETS_API_PROOF_STORE"] === "1")(
  "the store calls of the secrets API proof against the pinned OpenBao",
  () => {
    beforeAll(async () => {
      store = await startScratchStore(rootToken);
      standIn = await startKubernetesStandIn(names.namespace, {
        cert: store.caCert,
        key: store.caKey,
      });
      api = await startSecretsApi({
        openBaoAddress: store.address,
        namespace: names.namespace,
        keys,
        transport: recordingTransport(calls),
      });
      cluster = new StoreCallCluster({
        names,
        storeAddress: store.address,
        apiAddress: api.address,
        calls,
        container: store,
      });
    }, 180_000);

    afterAll(async () => {
      await api?.close();
      await standIn?.stop();
      await store?.stop();
    });

    test("sends each call that goes to the store in the order of the proof, with the proof's configuration and request builders", async () => {
      try {
        await configureScratch();
        const answers = await askServer(
          readyCluster(),
          names,
          keys,
          rootToken,
          values,
        );
        expectProofChecks(answers);
        expectStoreCalls();
        const audit = await readyStore().cat(proofAuditPath);
        expect(
          countAuditReads(audit, proofReaderName, proofMadeUpReadPath),
        ).toBe(2);
      } finally {
        printStoreCalls();
      }
    }, 180_000);

    test("the pinned store refuses the audit device call that the old proof made, with the error text of the store", async () => {
      const scratch = readyStore();
      const response = await fetch(
        `${scratch.address}/v1/sys/audit/${proofAuditDevice}`,
        {
          method: "POST",
          headers: {
            "X-Vault-Token": rootToken,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            type: "file",
            options: { file_path: proofAuditPath },
          }),
        },
      );
      expect(response.status).toBe(400);
      expect(await response.text()).not.toBe("");
    });
  },
);
