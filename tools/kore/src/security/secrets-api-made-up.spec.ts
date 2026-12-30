import { expect, test, vi } from "vitest";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";
import { drillValueSha256 } from "./secrets-drill-value-hash.js";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";

const madeUpValue = "made-up-value-7f3a";
const tokens: Record<string, Caller> = {
  "token-acme-writer": { suborg: "acme", roles: ["write"] },
};
const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
  listenerSpeaksTls: true,
};
const withoutOneFact = { ...allFacts, restoreDrillPassed: false };

function dependencies(options: {
  facts: Record<string, boolean>;
  madeUpValues: boolean;
}) {
  const write = vi.fn(async () => ({ version: 1 }));
  const log = vi.fn();
  return {
    deps: {
      verifier: { verify: async (token: string) => tokens[token] },
      store: {
        write,
        list: vi.fn(async () => []),
        currentVersion: vi.fn(async () => undefined),
        delete: vi.fn(async () => {}),
      },
      log,
      flagOn: () => true,
      environment: "kore-nonprod",
      madeUpValues: () => options.madeUpValues,
      firstValue: { read: async () => options.facts },
      drillValueHash: { read: async () => drillValueSha256(madeUpValue) },
      restorableBackup: refusesEveryRestorableBackup,
    },
    write,
    log,
  };
}

function putNamed(name: string, body: unknown): SecretsRequest {
  return {
    method: "PUT",
    path: `/v1/suborgs/acme/secrets/billing/${name}`,
    authorization: "Bearer token-acme-writer",
    body: JSON.stringify(body),
  };
}

test("accepts a made-up value under a made-up name while a fact is missing, when the setting is on", async () => {
  const { deps, write } = dependencies({
    facts: withoutOneFact,
    madeUpValues: true,
  });
  const response = await handleSecretsRequest(
    putNamed("made-up-api-key", { value: madeUpValue }),
    deps,
  );
  expect(response.status).toBe(200);
  expect(write).toHaveBeenCalledWith(
    "acme/billing/made-up-api-key",
    madeUpValue,
  );
});

test("refuses a made-up value under another name while a fact is missing, even when the setting is on", async () => {
  const { deps, write } = dependencies({
    facts: withoutOneFact,
    madeUpValues: true,
  });
  const response = await handleSecretsRequest(
    putNamed("api-key", { value: madeUpValue }),
    deps,
  );
  expect(response.status).toBe(409);
  expect(write).not.toHaveBeenCalled();
});

test("refuses a real-looking value under a made-up name while a fact is missing, even when the setting is on", async () => {
  const { deps, write } = dependencies({
    facts: withoutOneFact,
    madeUpValues: true,
  });
  const response = await handleSecretsRequest(
    putNamed("made-up-api-key", { value: "value-under-test-7f3a" }),
    deps,
  );
  expect(response.status).toBe(400);
  expect(write).not.toHaveBeenCalled();
});

test("refuses a made-up value under a made-up name while a fact is missing, when the setting is off", async () => {
  const { deps, write } = dependencies({
    facts: withoutOneFact,
    madeUpValues: false,
  });
  const response = await handleSecretsRequest(
    putNamed("made-up-api-key", { value: madeUpValue }),
    deps,
  );
  expect(response.status).toBe(409);
  expect(write).not.toHaveBeenCalled();
});

test.each([
  ["has no start", "value-under-test-7f3a"],
  ["is `Made-up-`", "Made-up-value-7f3a"],
  ["has a space before the start", " made-up-value-7f3a"],
  ["is `made-up` with no dash", "madeup-value-7f3a"],
])(
  "refuses a value that %s under a made-up name at all times, even while a fact is missing and the setting is on, and writes nothing",
  async (_reason, sent) => {
    const { deps, write } = dependencies({
      facts: withoutOneFact,
      madeUpValues: true,
    });
    const response = await handleSecretsRequest(
      putNamed("made-up-api-key", { value: sent }),
      deps,
    );
    expect(response.status).toBe(400);
    expect(write).not.toHaveBeenCalled();
  },
);

test.each([
  ["has no start", "api-key"],
  ["is `made-up` with no dash", "madeup-api-key"],
])(
  "refuses a made-up value under a name that %s while a fact is missing, and writes nothing",
  async (_reason, name) => {
    const { deps, write } = dependencies({
      facts: withoutOneFact,
      madeUpValues: true,
    });
    const response = await handleSecretsRequest(
      putNamed(name, { value: madeUpValue }),
      deps,
    );
    expect(response.status).toBe(409);
    expect(write).not.toHaveBeenCalled();
  },
);

test("refuses a value with no made-up start under a made-up name, even when every fact holds, whatever the setting", async () => {
  for (const madeUpValues of [false, true]) {
    const { deps, write } = dependencies({ facts: allFacts, madeUpValues });
    const response = await handleSecretsRequest(
      putNamed("made-up-api-key", { value: "value-under-test-7f3a" }),
      deps,
    );
    expect(response.status).toBe(400);
    expect(response.body.error).toContain("`made-up-`");
    expect(write).not.toHaveBeenCalled();
  }
});

test("a made-up field that the caller sends does not pass the gate", async () => {
  const { deps, write } = dependencies({
    facts: withoutOneFact,
    madeUpValues: true,
  });
  const response = await handleSecretsRequest(
    putNamed("api-key", { value: "value-under-test-7f3a", madeUp: true }),
    deps,
  );
  expect(response.status).toBe(409);
  expect(write).not.toHaveBeenCalled();
});

test("the answer and the log never hold a made-up value", async () => {
  const { deps, log } = dependencies({
    facts: withoutOneFact,
    madeUpValues: true,
  });
  const response = await handleSecretsRequest(
    putNamed("made-up-api-key", { value: madeUpValue }),
    deps,
  );
  expect(response.status).toBe(200);
  expect(JSON.stringify(response.body)).not.toContain(madeUpValue);
  for (const [line] of log.mock.calls) {
    expect(String(line)).not.toContain(madeUpValue);
  }
});
