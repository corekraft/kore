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
  writeMadeUpStep,
  type ChainDeps,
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

const login = chainLogin(repository, runner);
const deps: ChainDeps = {
  installAndLogin: startStore,
  open: login.open,
  pause: login.pause,
  close: login.close,
  applyVault: (expectedName) => applyVault(stackDeps(), expectedName),
  applyCredential: () => applyCredentialStack(stackDeps()),
  applyMadeUp: () => applyMadeUpRole(stackDeps()),
  applySecretsApi: () => applySecretsApi(stackDeps(), repository),
  writeMadeUp: () =>
    writeMadeUpStep({
      calls: new ProofCalls(runner),
      withAddress: (use) => use(cluster.address),
      print: (line) => {
        process.stdout.write(`${line}\n`);
      },
    }),
  restart: restartStore,
};
const actions = new ChainActions(deps);

for (const step of chainSteps) {
  test(`${step.name} gives ${step.expect}`, async () => {
    try {
      const outcome = await actions.run(step.action);
      expect(outcome.result).toBe(step.expect);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${message}\nStore error lines, without any token:\n${await logLines(cluster.container)}\nStand-in lines, without any token:\n${await logLines(cluster.standin)}\nDenied requests in the audit file (operation, path, error):\n${await auditDenials()}\nSecond plan, changed resources only (from the last detailed plan):\n${secondPlanOutput}`,
      );
    }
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
