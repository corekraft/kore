import { afterAll, beforeAll, expect, test } from "vitest";
import {
  ChainActions,
  ProofCalls,
  applyCredentialStack,
  applyMadeUpRole,
  applySecretsApi,
  applyVault,
  chainLogin,
  chainSteps,
  httpPost,
  writeMadeUpStep,
  type ChainDeps,
  type ChainStep,
} from "../../src/platform/index.js";
import { loginNamesOf } from "../../src/security/index.js";
import { auditLines as readAuditLines } from "./openbao-audit-lines-support.js";
import {
  auditPath,
  cluster,
  dockerFile,
  freshCluster,
  installNamespace,
  kubectlCalls,
  localLoginPath,
} from "./openbao-chain-store-calls-environment.js";
import { callDifference } from "./openbao-chain-store-calls-diff.js";
import {
  mountStandsCheck,
  revokeSelfCheck,
} from "./openbao-chain-store-calls-checks.js";
import {
  auditDenials,
  initializePaths,
  localServerConfig,
  logLines,
  repositoryOf,
  runner,
  secondPlanOutput,
} from "./openbao-chain-store-calls-support.js";
import {
  madeUpWriteCalls,
  noCalls,
  stepCalls,
} from "./openbao-chain-store-calls-calls.js";
import {
  restartStore,
  stackDeps,
  startStore,
  stopAll,
} from "./openbao-chain-store-calls-store.js";

const chainContext = "k3d-kore-local";
const openbaoNamespace = "openbao";
const repository = repositoryOf(chainContext, localLoginPath);
const storeRefusal403 =
  "refused: status 403. This store holds a value that the chain did not write. The way back does not remove it. Ask the lead.";
const acmePath = "kore-workers/acme/made-up-payments";
const globexPath = "kore-workers/globex/made-up-payments";
const globexSegment = "/globex/";
const bootstrapAccountKey = `${openbaoNamespace}/openbao-bootstrap`;
interface ReasonCheck {
  says: string[];
  doesNotSay?: string[];
  note?: string;
}
const reasonsOfStep: Record<string, ReasonCheck> = {
  "apply-with-wrong-cluster-name": {
    says: [
      "applies only to the cluster that expected_cluster_name names",
      'other than "kore-nonprod"',
    ],
    note: "The reported name is ephemeral, so the text names no cluster. The open-then-apply step (step 5) applies with kore-local on the same store and passes.",
  },
  "prepare-then-close": {
    says: ["cannot read"],
    doesNotSay: ["The ordinary login as the role"],
  },
  "close-again": {
    says: [
      "The bootstrap login gets 403",
      "the setup is in its normal state",
    ],
  },
};

function expectReason(stepName: string, message: string): void {
  const reasons = reasonsOfStep[stepName];
  const note = reasons?.note ? ` ${reasons.note}` : "";
  for (const text of reasons?.says ?? []) {
    expect(
      message,
      `The message of the step ${stepName} does not contain ${JSON.stringify(text)}. The message: ${message}.${note}`,
    ).toContain(text);
  }
  for (const text of reasons?.doesNotSay ?? []) {
    expect(
      message,
      `The message of the step ${stepName} contains ${JSON.stringify(text)}. The message: ${message}`,
    ).not.toContain(text);
  }
}

const login = chainLogin(repository, runner);
const printLine = (line: string) => {
  process.stdout.write(`${line}\n`);
};
const recordOfRun = memoryWritten();
const deps: ChainDeps = {
  installAndLogin: async () => {
    await startStore();
    installNamespace(openbaoNamespace);
  },
  open: login.open,
  pause: login.pause,
  close: login.close,
  applyVault: (expectedName) => applyVault(stackDeps(), expectedName),
  applyCredential: () => applyCredentialStack(stackDeps()),
  applyMadeUp: () => applyMadeUpRole(stackDeps()),
  applySecretsApi: () => applySecretsApi(stackDeps(), repository),
  writeMadeUp: (written) =>
    writeMadeUpStep({
      calls: new ProofCalls(runner),
      withAddress: (use) => use(cluster.address),
      print: printLine,
      written,
    }),
  readChecks: login.readChecks,
  restart: restartStore,
};
const actions = new ChainActions(deps);

beforeAll(() => {
  freshCluster();
});

function memoryWritten() {
  const paths = new Set<string>();
  return {
    has: (path: string) => paths.has(path),
    mark: async (path: string) => {
      paths.add(path);
    },
    paths: () => [...paths],
  };
}

function breakingAfterAcme(address: string) {
  const post = httpPost(address);
  return async (path: string, body: unknown, token?: string) => {
    if (path.includes(globexSegment) && token !== undefined) {
      throw new Error("The first try breaks after acme, as the test plans.");
    }
    return post(path, body, token);
  };
}

async function withStoreLogs(body: () => Promise<void>): Promise<void> {
  try {
    await body();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${message}\nStore error lines, without any token:\n${await logLines(cluster.container)}\nStand-in lines, without any token:\n${await logLines(cluster.standin)}\nDenied requests in the audit file (operation, path, error):\n${await auditDenials()}\nSecond plan, changed resources only (from the last detailed plan):\n${secondPlanOutput}`,
    );
  }
}

async function withCalls(
  expected: string[],
  body: () => Promise<void>,
): Promise<void> {
  const before = kubectlCalls().length;
  let failure: unknown;
  try {
    await body();
  } catch (error) {
    failure = error;
  }
  const ran = kubectlCalls().slice(before);
  const difference = callDifference(expected, ran);
  expect(
    ran,
    `The kubectl calls differ from the expected list: ${expected.length} expected, ${ran.length} ran. Lines marked - were expected and did not run, lines marked + ran and were not expected. In order:\n${difference.join("\n")}`,
  ).toEqual(expected);
  if (failure !== undefined) {
    throw failure;
  }
}

function testWithCalls(
  name: string,
  expected: string[],
  body: () => Promise<void>,
): void {
  test(name, () => withStoreLogs(() => withCalls(expected, body)), 900_000);
}

function madeUpWriteTests(step: ChainStep): void {
  testWithCalls(
    `${step.name}: a first try that breaks after acme leaves only acme in the record`,
    madeUpWriteCalls,
    async () => {
      await expect(
        writeMadeUpStep({
          calls: new ProofCalls(runner),
          withAddress: (use) => use(cluster.address),
          print: printLine,
          written: recordOfRun,
          postAt: breakingAfterAcme,
        }),
      ).rejects.toThrow("The first try breaks after acme");
      expect(recordOfRun.paths()).toEqual([acmePath]);
    },
  );

  testWithCalls(
    `${step.name} gives ${step.expect} on a second start, which writes only globex`,
    madeUpWriteCalls,
    async () => {
      const outcome = await actions.run("write-made-up-values", {
        written: recordOfRun,
      });
      expect(outcome.result).toBe(step.expect);
      expect(outcome.message).toContain(`${acmePath}: already written`);
      expect(outcome.message).toContain(`${globexPath}: written`);
      expect(recordOfRun.paths()).toEqual([acmePath, globexPath]);
    },
  );

  testWithCalls(
    `${step.name} stops on a value that somebody else made, and names the way back`,
    madeUpWriteCalls,
    async () => {
      const outcome = await actions.run("write-made-up-values", {
        written: memoryWritten(),
      });
      expect(outcome.result).toBe("refused");
      expect(outcome.message).toContain(storeRefusal403);
    },
  );
}

for (const step of chainSteps) {
  if (step.action === "write-made-up-values") {
    madeUpWriteTests(step);
    continue;
  }
  testWithCalls(
    `${step.name} gives ${step.expect}`,
    stepCalls(step.name),
    async () => {
      const outcome = await actions.run(step.action);
      expect(outcome.result).toBe(step.expect);
      expectReason(step.name, outcome.message);
    },
  );
  if (step.action === "prepare-close") {
    mountStandsCheck();
  }
  if (step.action === "read-first-start") {
    revokeSelfCheck();
  }
}

testWithCalls(
  "after the last chain step, the account openbao-bootstrap does not exist in the stub cluster",
  noCalls,
  async () => {
    expect([...cluster.accounts]).not.toContain(bootstrapAccountKey);
  },
);

testWithCalls(
  "the audit file holds each initialize request in the order the local server configuration names",
  noCalls,
  async () => {
    const lines = await readAuditLines(
      dockerFile,
      cluster.container,
      auditPath,
    );
    const requests = lines
      .map(
        (line) =>
          JSON.parse(line) as {
            type?: string;
            time?: string;
            request?: { operation?: string; path?: string };
          },
      )
      .filter((entry) => entry.type === "request")
      .map((entry) => ({
        operation: entry.request?.operation ?? "",
        path: entry.request?.path ?? "",
        time: entry.time ?? "",
      }));
    const expected = initializePaths(await localServerConfig());
    const initialize = requests.filter(
      (request) =>
        ["create", "update"].includes(request.operation) &&
        expected.includes(request.path),
    );
    const sequence = initialize
      .map((request) => `${request.time} ${request.path}`)
      .join("\n");
    expect(
      initialize.map((request) => request.path),
      `initialize requests with times:\n${sequence}`,
    ).toEqual(expected);
  },
);

const approvedRoles = [
  "kore-credential-provider",
  "kore-openbao-snapshot",
  "kore-signin-test-job",
  "kore-signin-test-sweeper",
  "kore-suborgs",
  "made-up-payments",
  "secrets-api-acme",
  "secrets-api-globex",
];
const approvedPolicies = [...approvedRoles, "bootstrap"];

testWithCalls(
  "the operator login names the approved roles and policies, and both sign-in roles are among them",
  noCalls,
  async () => {
    const names = await loginNamesOf(repository.root, repository.environment);
    expect(
      [...names.roles].sort(),
      `The operator login names ${names.roles.length} roles, and the approved list has ${approvedRoles.length}. Add or remove roles in ${localLoginPath}, then run this test again.`,
    ).toEqual([...approvedRoles].sort());
    expect(
      [...names.policies].sort(),
      `The operator login names ${names.policies.length} policies, and the approved list has ${approvedPolicies.length}. Add or remove policies in ${localLoginPath}, then run this test again.`,
    ).toEqual([...approvedPolicies].sort());
    expect(names.roles).toEqual(
      expect.arrayContaining([
        "kore-signin-test-job",
        "kore-signin-test-sweeper",
      ]),
    );
  },
);

afterAll(async () => {
  await stopAll();
}, 120_000);
