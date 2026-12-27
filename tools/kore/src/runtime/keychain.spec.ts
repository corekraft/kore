import { expect, test, vi } from "vitest";
import {
  keychainAccount,
  localReferenceTokenService,
  readKeychainSecret,
  sopsIdentityService,
  sopsRunOptions,
} from "./keychain.js";
import { CommandError, type RunResult, type Runner } from "./runner.js";

const identity = "AGE-SECRET-KEY-1EXAMPLE";

function runnerReturning(stdout: string) {
  const run = vi.fn<Runner["run"]>(async (): Promise<RunResult> => ({
    stdout,
    stderr: "",
    code: 0,
  }));
  const runner: Runner = { run };
  return { runner, run };
}

test("an age identity is read from the keychain item named for its environment, under the kore account", async () => {
  const { runner, run } = runnerReturning(`${identity}\n`);
  await expect(
    readKeychainSecret(runner, sopsIdentityService("nonprod")),
  ).resolves.toBe(identity);
  expect(run).toHaveBeenCalledWith(
    "security",
    [
      "find-generic-password",
      "-s",
      "kore.sops-age.nonprod",
      "-a",
      keychainAccount,
      "-w",
    ],
    { capture: true },
  );
});

test("a keychain item that the runner cannot read is named, with the command that creates it and no value", async () => {
  const absent = new CommandError("security", [], {
    stdout: "",
    stderr: "The specified item could not be found in the keychain.",
    code: 44,
  });
  const run = vi.fn<Runner["run"]>(async () => {
    throw absent;
  });
  const runner: Runner = { run };
  await expect(
    readKeychainSecret(runner, localReferenceTokenService),
  ).rejects.toThrow(
    new Error(
      "keychain item kore.local.reference-api-token (account kore) was not found. Create it with `security add-generic-password -s kore.local.reference-api-token -a kore -w`, type the value at the prompt, then rerun.",
    ),
  );
});

test("sops with the keychain read on gets its age identity in SOPS_AGE_KEY for that one process and keeps its other options", async () => {
  const { runner, run } = runnerReturning(`${identity}\n`);
  const options = await sopsRunOptions(
    runner,
    { environment: "nonprod", keychain: true },
    { capture: true },
  );
  expect(options.env?.["SOPS_AGE_KEY"]).toBe(identity);
  expect(options.capture).toBe(true);
  expect(run).toHaveBeenCalledWith(
    "security",
    expect.arrayContaining(["kore.sops-age.nonprod"]),
    { capture: true },
  );
});

test("sops with the keychain read off keeps the file-based identity and never reads the keychain", async () => {
  const { runner, run } = runnerReturning("");
  const options = await sopsRunOptions(
    runner,
    { environment: "nonprod", keychain: false },
    { capture: true },
  );
  expect(options).toEqual({ capture: true });
  expect(run).not.toHaveBeenCalled();
});

test("a keychain failure other than not-found keeps its own cause and is not reported as a missing item", async () => {
  const locked = new CommandError("security", [], {
    stdout: "",
    stderr: "User interaction is not allowed.",
    code: 36,
  });
  const run = vi.fn<Runner["run"]>(async () => {
    throw locked;
  });
  const runner: Runner = { run };
  await expect(
    readKeychainSecret(runner, localReferenceTokenService),
  ).rejects.toBe(locked);
});
