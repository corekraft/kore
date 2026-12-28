import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import {
  configuredSandboxApi,
  readSettings,
  sandboxApiValuesFile,
  waitForServiceRollout,
} from "./substrate-settings.js";

const context = "k3d-kore-local";
const serviceNamespace = "agent-runtime--nonprod";
const substrateValues = `helm get values kore-agent-substrate --namespace ate-system --kube-context ${context} --all -o json`;
const serviceValues = `helm get values kore-agent-runtime --namespace ${serviceNamespace} --kube-context ${context} --all -o json`;

function answering(
  answers: Record<string, { stdout?: string; stderr?: string; code?: number }>,
): Runner {
  return {
    run: vi.fn(async (command: string, args: readonly string[]) => {
      const key = [command, ...args].join(" ");
      const answer = answers[key];
      if (answer === undefined) {
        throw new Error(`no answer for ${key}`);
      }
      const result: RunResult = {
        stdout: answer.stdout ?? "",
        stderr: answer.stderr ?? "",
        code: answer.code ?? 0,
      };
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    }),
  };
}

describe("sandboxApiValuesFile", () => {
  test("writes the sandbox API flag as given, and no other key, in the values file", () => {
    expect(sandboxApiValuesFile(true)).toBe(
      '{"flags":{"agent-runtime.sandbox-api":true}}',
    );
  });

  test("turns only the sandbox API flag off in the values file the start passes", () => {
    expect(sandboxApiValuesFile(false)).toBe(
      '{"flags":{"agent-runtime.sandbox-api":false}}',
    );
  });
});

describe("configuredSandboxApi", () => {
  test("is false when the environment has no flag file", () => {
    expect(configuredSandboxApi(undefined)).toBe(false);
  });

  test("is false when the flag file has no sandbox API key", () => {
    expect(
      configuredSandboxApi('{"flags":{"agent-runtime.substrate":true}}'),
    ).toBe(false);
  });

  test("is the value of the sandbox API key in the flag file", () => {
    expect(
      configuredSandboxApi('{"flags":{"agent-runtime.sandbox-api":true}}'),
    ).toBe(true);
  });

  test("refuses a sandbox API value that is not true or false, and names the key", () => {
    expect(() =>
      configuredSandboxApi('{"flags":{"agent-runtime.sandbox-api":"yes"}}'),
    ).toThrow(
      /agent-runtime\.sandbox-api.*true or false.*infra\/environments\/local\/flags\/agent-runtime\.json.*kore platform up --environment local again/s,
    );
  });

  test("refuses a flag file that is not JSON, and names the file and the rerun", () => {
    expect(() => configuredSandboxApi("{")).toThrow(
      /not JSON.*infra\/environments\/local\/flags\/agent-runtime\.json.*kore platform up --environment local again/s,
    );
  });
});

describe("readSettings", () => {
  test("reads the writes and the owners from the substrate release and the sandbox API from the service release", async () => {
    const runner = answering({
      [substrateValues]: {
        stdout: JSON.stringify({
          store: { substrateWrites: false },
          apiServer: { bootstrapOwners: ["kore-no-bootstrap-owner"] },
        }),
      },
      [serviceValues]: {
        stdout: JSON.stringify({
          flags: { "agent-runtime.sandbox-api": true },
        }),
      },
    });

    await expect(
      readSettings({ runner, kubeContext: context }, serviceNamespace),
    ).resolves.toEqual({
      storeWrites: false,
      bootstrapOwners: ["kore-no-bootstrap-owner"],
      sandboxApi: true,
    });
  });

  test("refuses helm values that are not JSON, and names the release", async () => {
    const runner = answering({
      [substrateValues]: { stdout: "not json" },
    });

    await expect(
      readSettings({ runner, kubeContext: context }, serviceNamespace),
    ).rejects.toThrow(
      /kore-agent-substrate.*ate-system.*not JSON.*helm get values kore-agent-substrate --namespace ate-system --kube-context k3d-kore-local --all.*kore platform up --environment local again/s,
    );
  });

  test("refuses bootstrap owners that are not a list of names, and names the release, the command and the rerun", async () => {
    const runner = answering({
      [substrateValues]: {
        stdout: JSON.stringify({ apiServer: { bootstrapOwners: "owner" } }),
      },
      [serviceValues]: { stdout: "{}" },
    });

    await expect(
      readSettings({ runner, kubeContext: context }, serviceNamespace),
    ).rejects.toThrow(
      /kore-agent-substrate.*bootstrapOwners.*helm get values kore-agent-substrate.*kore platform up --environment local again/s,
    );
  });
});

describe("waitForServiceRollout", () => {
  test("waits for the rollout of the service Deployment in its namespace", async () => {
    const command = `kubectl --context ${context} rollout status deployment/agent-runtime -n ${serviceNamespace} --timeout=600s`;
    const runner = answering({
      [command]: { stdout: "successfully rolled out" },
    });

    await expect(
      waitForServiceRollout({ runner, kubeContext: context }, serviceNamespace),
    ).resolves.toBeUndefined();
  });
});
