import { describe, expect, test } from "vitest";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { endRun, type EndingFacts } from "./openbao-local-login-ending.js";
import {
  cluster,
  memoryFiles,
  ran,
  type Scenario,
} from "./openbao-local-login-proof.fixtures.js";

function endingWith(
  scenario: Scenario = {},
  overrides: Partial<EndingFacts> = {},
) {
  const fake = cluster({ accountStands: true, ...scenario });
  const lines: string[] = [];
  const files = memoryFiles();
  const facts: EndingFacts = {
    print: (line) => lines.push(line),
    calls: new ProofCalls(fake.runner),
    files,
    stateDirectory: "/work/proof",
    applied: false,
    started: true,
    opened: true,
    created: true,
    sealKept: true,
    accountOpen: true,
    mountRemoved: false,
    ...overrides,
  };
  return { ...fake, lines, files, facts };
}

describe("endRun: the login account", () => {
  test("removes the login account it opened, and prints the removal", async () => {
    const { calls, lines, facts } = endingWith();

    await endRun(facts);

    expect(ran(calls, "delete serviceaccount openbao-bootstrap")).toBe(true);
    expect(lines).toContain(
      "step 8 way-back: removed service account openbao-bootstrap",
    );
  });

  test("removes no account when none was opened", async () => {
    const { calls, facts } = endingWith({}, { accountOpen: false });

    await endRun(facts);

    expect(ran(calls, "delete serviceaccount")).toBe(false);
  });

  test("fails the way back, and names the failure, when the account cannot be removed", async () => {
    const { facts } = endingWith({
      failingCommands: [{ part: "delete serviceaccount", stderr: "forbidden" }],
    });

    await expect(endRun(facts)).rejects.toThrow(/The way back failed/);
  });
});

describe("endRun: what stays", () => {
  test("names the login mount that stays, with its role", async () => {
    const { lines, facts } = endingWith();

    await endRun(facts);

    expect(lines).toContain(
      "step 8 way-back: login mount bootstrap stays on the server, with its role bootstrap",
    );
  });

  test("names the release and the namespace that stay when the run created them", async () => {
    const { lines, facts } = endingWith();

    await endRun(facts);

    expect(lines).toContain(
      "step 8 way-back: release openbao stays in namespace openbao of k3d-kore-local",
    );
  });

  test("names the seal key with its node, and says it stays", async () => {
    const { lines, facts } = endingWith();

    await endRun(facts);

    expect(lines).toContain(
      "step 8 way-back: seal key /run/kore/openbao/static-seal.key on k3d-kore-local-server-0 stays",
    );
  });
});

describe("endRun: the state directory", () => {
  test("keeps the state directory after a run that did not apply, and says the next run continues", async () => {
    const { files, lines, facts } = endingWith();

    await endRun(facts);

    expect(files.removed).toEqual([]);
    expect(lines).toContain(
      "step 8 way-back: state directory /work/proof stays, so the next run continues where this one stopped",
    );
  });

  test("removes the state directory only after a run that applied, and prints that it did", async () => {
    const { files, lines, facts } = endingWith(
      {},
      { applied: true, accountOpen: false, mountRemoved: true },
    );

    await endRun(facts);

    expect(files.removed).toEqual(["/work/proof"]);
    expect(lines).toContain("step 8 way-back: removed state directory");
  });
});
