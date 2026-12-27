import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { loadRepository } from "../config/index.js";
import { runProofPerson } from "./proof-person.js";
import {
  donePage,
  emptyState,
  fakeUsers,
  recording,
  replied,
  signInFormAt,
} from "./proof-person.fixtures.js";

vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  keycloakHostname: () => "keycloak.platform.kore.internal",
  loadRepository: async () => ({
    environment: { kubeContext: "k3d-kore-local" },
    catalog: {
      components: [
        { name: "kore-agent-runtime", namespace: "agent-runtime--nonprod" },
      ],
    },
  }),
}));
vi.mock("../cluster/index.js", () => ({
  assertExpectedCluster: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({
  liveEnvironment: () => "local",
  ProcessRunner: class {},
}));
vi.mock("./keycloak-test-user.js", () => ({
  defaultRealm: "platform",
  KeycloakTestUsers: { connect: vi.fn() },
}));
vi.mock(
  "node:fs/promises",
  async () => (await import("./memory-files.fixtures.js")).memoryFilesPromises,
);

const kubeContext = "k3d-kore-local";

function gatedCodes(...codes: string[]) {
  let reached!: () => void;
  const waiting = new Promise<void>((resolve) => {
    reached = resolve;
  });
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  async function* codesOfRun() {
    reached();
    await opened;
    yield* codes;
  }
  return { codes: codesOfRun(), waiting, open };
}

test("keeps the record of a newer run when an older run ends after that run saved its state", async () => {
  const state = await emptyState();
  const fake = fakeUsers(state);
  const repository = await loadRepository("local");
  const older = recording({
    replies: [
      replied({ body: signInFormAt("/login") }),
      replied({ body: donePage }),
    ],
  });
  const olderCodes = gatedCodes("ABCD-EFGH");
  const newerCodes = gatedCodes();
  const olderRun = runProofPerson(
    repository,
    older.runner,
    fake.users,
    state,
    olderCodes.codes,
  );
  await olderCodes.waiting;
  const newerRun = runProofPerson(
    repository,
    recording().runner,
    fake.users,
    state,
    newerCodes.codes,
  );
  await newerCodes.waiting;

  olderCodes.open();
  await olderRun;

  expect(
    JSON.parse(await readFile(join(state, "proof-person.json"), "utf8")),
  ).toEqual({
    kubeContext,
    username: expect.stringMatching(/^proof-person-[0-9a-f]{8}$/),
    subject: "subject-2",
  });
  expect([...fake.live]).toEqual(["subject-2"]);

  newerCodes.open();
  await newerRun;
  expect(fake.live.size).toBe(0);
});
