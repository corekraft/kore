import { expect, test, vi } from "vitest";
import { loadRepository } from "../config/index.js";
import { runProofPerson, stateDirectoryOf } from "./proof-person.js";
import { approveSignIn } from "./proof-person-sign-in.js";
import {
  emptyState,
  fakeUsers,
  loginPage,
  recording,
  replied,
} from "./proof-person.fixtures.js";

vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  keycloakHostname: () => "keycloak.platform.kore.internal",
  loadRepository: async () => ({
    environment: {},
    catalog: (await import("./proof-person.fixtures.js")).catalog,
  }),
}));
vi.mock("./keycloak-test-user.js", () => ({ defaultRealm: "platform" }));

const fullCommand =
  "npm --prefix tools/kore run build && node tools/kore/dist/src/testing/proof-person.js make <state-directory>";

const person = { username: "proof-person-ab12", password: "secret-value" };

async function signInFailure(replies: string[]): Promise<Error> {
  const repository = await loadRepository("local");
  const { runner } = recording({ replies });
  const failure = await approveSignIn(
    repository,
    runner,
    person,
    "ABCD-EFGH",
  ).then(
    () => undefined,
    (error: unknown) => error as Error,
  );
  expect(failure).toBeInstanceOf(Error);
  return failure!;
}

test("names the full make command when Keycloak shows no sign-in form for the code", async () => {
  const failure = await signInFailure([
    replied({ body: "<p>Invalid code</p>" }),
  ]);

  expect(failure.message).toContain(fullCommand);
});

test("names the full make command when Keycloak answers without the device login success page", async () => {
  const failure = await signInFailure([
    replied({ body: loginPage }),
    replied({ body: "<p>Not granted</p>", status: 500 }),
  ]);

  expect(failure.message).toContain(fullCommand);
});

test("names the full make command when Keycloak refuses the made-up person", async () => {
  const failure = await signInFailure([
    replied({ body: loginPage }),
    replied({ body: loginPage }),
  ]);

  expect(failure.message).toContain(fullCommand);
});

test("names the full make command when another owner set the ConfigMap", async () => {
  const state = await emptyState();
  const { runner } = recording({
    configMap: JSON.stringify({ data: { "owner-login": "someone-else" } }),
  });

  await expect(
    runProofPerson(
      await loadRepository("local"),
      runner,
      fakeUsers(state).users,
      state,
    ),
  ).rejects.toThrow(fullCommand);
});

test("reads the state directory from a make step", () => {
  expect(stateDirectoryOf(["make", "/run/state"])).toBe("/run/state");
});

test("names the full make command when the step is given no state directory", () => {
  expect(() => stateDirectoryOf(["make"])).toThrow(fullCommand);
});
