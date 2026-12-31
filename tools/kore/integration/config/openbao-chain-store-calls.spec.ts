import { afterAll, expect, test } from "vitest";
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
} from "./openbao-chain-store-calls-environment.js";
import {
  auditDenials,
  initializePaths,
  localServerConfig,
  logLines,
  repository,
  runner,
  secondPlanOutput,
} from "./openbao-chain-store-calls-support.js";
import {
  restartStore,
  stackDeps,
  startStore,
  stopAll,
} from "./openbao-chain-store-calls-store.js";

const acmePath = "kore-workers/acme/made-up-payments";
const globexPath = "kore-workers/globex/made-up-payments";
const globexSegment = "/globex/";

const login = chainLogin(repository, runner);
const printLine = (line: string) => {
  process.stdout.write(`${line}\n`);
};
const recordOfRun = memoryWritten();
const deps: ChainDeps = {
  installAndLogin: startStore,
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

function madeUpWriteTests(step: ChainStep): void {
  test(`${step.name}: a first try that breaks after acme leaves only acme in the record`, async () => {
    await withStoreLogs(async () => {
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
    });
  }, 900_000);

  test(`${step.name} gives ${step.expect} on a second start, which writes only globex`, async () => {
    await withStoreLogs(async () => {
      const outcome = await actions.run("write-made-up-values", {
        written: recordOfRun,
      });
      expect(outcome.result).toBe(step.expect);
      expect(outcome.message).toContain(`${acmePath}: already written`);
      expect(outcome.message).toContain(`${globexPath}: written`);
      expect(recordOfRun.paths()).toEqual([acmePath, globexPath]);
    });
  }, 900_000);

  test(`${step.name} stops on a value that somebody else made, and names the way back`, async () => {
    await withStoreLogs(async () => {
      const outcome = await actions.run("write-made-up-values", {
        written: memoryWritten(),
      });
      expect(outcome.result).toBe("refused");
      expect(outcome.message).toContain(
        "Run mise run secrets-local-chain-way-back, then start the chain new.",
      );
    });
  }, 900_000);
}

for (const step of chainSteps) {
  if (step.action === "write-made-up-values") {
    madeUpWriteTests(step);
    continue;
  }
  test(`${step.name} gives ${step.expect}`, async () => {
    await withStoreLogs(async () => {
      const outcome = await actions.run(step.action);
      expect(outcome.result).toBe(step.expect);
    });
  }, 900_000);
}

test("the audit file holds each initialize request in the order the local server configuration names", async () => {
  const lines = await readAuditLines(dockerFile, cluster.container, auditPath);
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
});

test("the close names 24 roles and 25 policies, and both sign-in roles are among the roles", async () => {
  const names = await loginNamesOf(repository.root, repository.environment);
  const summary = `${names.roles.length} roles and ${names.policies.length} policies`;
  console.log(`openbao-bootstrap close: the operator login names ${summary}`);
  expect(
    { roles: names.roles.length, policies: names.policies.length },
    `The operator login names ${summary}, and the expected count is 24 roles and 25 policies. Add or remove the named roles and policies in infra/environments/local/values/openbao-operator-login.yaml, then run this test again.`,
  ).toEqual({ roles: 24, policies: 25 });
  expect(names.roles).toEqual(
    expect.arrayContaining([
      "kore-signin-test-job",
      "kore-signin-test-sweeper",
    ]),
  );
});

afterAll(async () => {
  await stopAll();
}, 120_000);
