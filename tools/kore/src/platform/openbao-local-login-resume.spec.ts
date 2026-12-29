import { describe, expect, test } from "vitest";
import { LocalLoginProof } from "./openbao-local-login-proof.js";
import {
  cluster,
  depsFor,
  isSealMake,
  jwt,
  memoryFiles,
  ran,
  share,
  token,
  type MemoryFiles,
  type Scenario,
} from "./openbao-local-login-proof.fixtures.js";

const recordFile = "/work/proof/record.json";
const stateFile = "/work/proof/terraform.tfstate";
const recoveryFails = {
  part: "sys/rotate/recovery/init",
  stderr: "recovery refused",
};

async function failureOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return "";
  } catch (error) {
    return (error as Error).message;
  }
}

async function start(files: MemoryFiles, scenario: Scenario = {}) {
  const fake = cluster(scenario);
  const { deps, lines } = depsFor(fake.runner, {}, files);
  const failure = await failureOf(() => new LocalLoginProof(deps).run());
  return { ...fake, lines, failure };
}

describe("LocalLoginProof: a second start reads the record", () => {
  test("skips each passed step, and makes no seal key and no release again", async () => {
    const files = memoryFiles();
    const first = await start(files, { failingCommands: [recoveryFails] });
    expect(first.failure).toMatch(/recovery refused/);

    const second = await start(files, { namespaceExists: true });

    expect(second.failure).toBe("");
    expect(second.calls.some(isSealMake)).toBe(false);
    expect(ran(second.calls, "helm upgrade")).toBe(false);
    expect(second.lines).toContain(
      "step 1 make-seal-key: passed in an earlier run",
    );
    expect(second.lines).toContain(
      "step 2 install-openbao: passed in an earlier run",
    );
  });

  test("accepts an existing namespace when the record says this run made it", async () => {
    const files = memoryFiles();
    await start(files, { failingCommands: [recoveryFails] });

    const second = await start(files, { namespaceExists: true });

    expect(second.failure).toBe("");
    expect(second.lines.join("\n")).not.toMatch(/already exists/);
  });

  test("refuses an existing namespace when no record stands, and changes nothing", async () => {
    const files = memoryFiles();

    const fake = await start(files, { namespaceExists: true });

    expect(fake.failure).toMatch(
      /no record of an earlier run says that this proof made it/,
    );
    expect(ran(fake.calls, "docker")).toBe(false);
    expect(ran(fake.calls, "helm")).toBe(false);
    expect(files.texts.size).toBe(0);
    expect(files.directories.size).toBe(0);
  });

  test("refuses an unreadable record, and changes nothing", async () => {
    const files = memoryFiles({ [recordFile]: "not json" });

    const fake = await start(files);

    expect(fake.failure).toMatch(/is not a record of this proof/);
    expect(ran(fake.calls, "helm")).toBe(false);
    expect(files.texts.get(recordFile)).toBe("not json");
    expect(files.removed).toEqual([]);
  });

  test("writes the record with the four passed steps, and no secret", async () => {
    const files = memoryFiles();

    await start(files, { failingCommands: [recoveryFails] });

    const written = files.texts.get(recordFile) ?? "";
    expect(JSON.parse(written)).toEqual({
      namespaceMadeByRun: true,
      passed: [
        "make-seal-key",
        "install-openbao",
        "login-as-bootstrap",
        "apply-vault-stack",
      ],
    });
    for (const secret of [token, jwt, share]) {
      expect(written).not.toContain(secret);
    }
  });
});

describe("LocalLoginProof: a failed step keeps the store", () => {
  test("logs in again after a failed step 4", async () => {
    const files = memoryFiles();
    const first = await start(files, {
      failingCommands: [{ part: "tofu", stderr: "tofu refused" }],
    });
    expect(first.failure).toMatch(/tofu refused/);

    const second = await start(files);

    expect(second.failure).toBe("");
    expect(ran(second.calls, "auth/bootstrap/login")).toBe(true);
    expect(ran(second.calls, "create token")).toBe(true);
  });

  test("starts at step 7 with no login after step 6 passed", async () => {
    const files = memoryFiles();
    const first = await start(files, { sealedForever: true });
    expect(first.failure).toMatch(/stayed sealed after its pod was deleted/);

    const second = await start(files);

    expect(second.failure).toBe("");
    expect(second.lines).toContain(
      "step 6 remove-login-mount: passed in an earlier run",
    );
    expect(ran(second.calls, "auth/bootstrap/login")).toBe(false);
    expect(ran(second.calls, "create serviceaccount")).toBe(false);
    expect(ran(second.calls, "create token")).toBe(false);
  });

  test("keeps the state directory after a failed step, and removes it after the whole run passes", async () => {
    const files = memoryFiles();
    await start(files, { failingCommands: [recoveryFails] });
    expect(files.removed).toEqual([]);

    const second = await start(files);

    expect(second.failure).toBe("");
    expect(files.removed).toEqual(["/work/proof"]);
  });
});

describe("LocalLoginProof: a plan or state that holds a secret stops the run", () => {
  test("refuses a plan that holds the login token, before any apply", async () => {
    const fake = await start(memoryFiles(), { planHoldsToken: true });

    expect(fake.failure).toMatch(/holds the login token or a recovery share/);
    expect(ran(fake.calls, "apply")).toBe(false);
    expect(fake.lines.join("\n")).not.toContain(token);
  });

  test("refuses a state that holds a recovery share after step 5, and writes nothing more", async () => {
    const files = memoryFiles({ [stateFile]: "{}" });

    const fake = await start(files, { stateHoldsShare: true });

    expect(fake.failure).toMatch(/holds the login token or a recovery share/);
    expect(ran(fake.calls, "auth disable bootstrap")).toBe(false);
    expect(fake.lines.join("\n")).not.toContain(share);
  });
});

describe("LocalLoginProof: a restart after apply", () => {
  test("re-plans with the kept state file, and applies nothing it has not planned", async () => {
    const files = memoryFiles({ [stateFile]: "{}" });
    const first = await start(files, { secondPlanNotEmpty: true });
    expect(first.failure).toMatch(
      /still changes vault_mount\.secret \(create\)/,
    );
    expect(files.removed).toEqual([]);

    const second = await start(files);

    expect(second.failure).toBe("");
    const plans = second.calls.filter(
      (call) => call.command === "tofu" && call.args.includes("plan"),
    );
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) {
      expect(plan.args).toContain(`-state=${stateFile}`);
    }
  });
});
