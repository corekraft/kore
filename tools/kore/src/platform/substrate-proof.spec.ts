import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { readClosedProofFromCluster } from "./substrate-proof.js";

const context = "k3d-kore-local";
const apiPods = `kubectl --context ${context} get pods -n ate-system -l app=ate-api-server -o json`;
const storePod = `kubectl --context ${context} get pod ate-golden-store-0 -n ate-system -o json`;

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

function apiPod(owners: string[]) {
  return {
    spec: {
      containers: [
        {
          name: "ate-api-server",
          args: [
            "--egress-gateway-spiffe-id=",
            ...owners.map((owner) => `--authz-bootstrap-owners=${owner}`),
          ],
        },
      ],
    },
  };
}

function storePodMounting(keys: string[]) {
  return {
    spec: {
      volumes: [
        {
          name: "rights",
          secret: { items: keys.map((key) => ({ key, path: "s3.json" })) },
        },
      ],
    },
  };
}

describe("readClosedProofFromCluster", () => {
  test("names only the bootstrap owners that the running ate-api-server pods are given", async () => {
    const runner = answering({
      [apiPods]: {
        stdout: JSON.stringify({
          items: [apiPod(["kore-no-bootstrap-owner"])],
        }),
      },
      [storePod]: {
        stdout: JSON.stringify(storePodMounting(["s3-closed.json"])),
      },
    });

    await expect(
      readClosedProofFromCluster({ runner, kubeContext: context }),
    ).resolves.toEqual({
      owners: ["kore-no-bootstrap-owner"],
      storeMountsClosedFile: true,
    });
  });

  test("a store pod that mounts the open identities file does not prove the close", async () => {
    const runner = answering({
      [apiPods]: {
        stdout: JSON.stringify({
          items: [apiPod(["kore-no-bootstrap-owner"])],
        }),
      },
      [storePod]: {
        stdout: JSON.stringify(storePodMounting(["s3-open.json"])),
      },
    });

    await expect(
      readClosedProofFromCluster({ runner, kubeContext: context }),
    ).resolves.toMatchObject({ storeMountsClosedFile: false });
  });

  test("no running ate-api-server pod gives no owners, so no proof", async () => {
    const runner = answering({
      [apiPods]: { stdout: JSON.stringify({ items: [] }) },
      [storePod]: {
        stdout: JSON.stringify(storePodMounting(["s3-closed.json"])),
      },
    });

    await expect(
      readClosedProofFromCluster({ runner, kubeContext: context }),
    ).resolves.toMatchObject({ owners: [] });
  });
});

describe("readClosedProofFromCluster and its store pod", () => {
  test("a store pod with no rights volume names the describe command with its context and the rerun", async () => {
    const runner = answering({
      [apiPods]: {
        stdout: JSON.stringify({
          items: [apiPod(["kore-no-bootstrap-owner"])],
        }),
      },
      [storePod]: { stdout: JSON.stringify({ spec: { volumes: [] } }) },
    });

    await expect(
      readClosedProofFromCluster({ runner, kubeContext: context }),
    ).rejects.toThrow(
      /ate-golden-store-0.*kubectl --context k3d-kore-local describe pod ate-golden-store-0 --namespace ate-system.*kore platform up --environment local again/s,
    );
  });

  test("a store pod that cannot be read is a failed read, not a proof", async () => {
    const runner = answering({
      [apiPods]: {
        stdout: JSON.stringify({
          items: [apiPod(["kore-no-bootstrap-owner"])],
        }),
      },
      [storePod]: { stderr: "connection refused", code: 1 },
    });

    await expect(
      readClosedProofFromCluster({ runner, kubeContext: context }),
    ).rejects.toThrow(/connection refused/);
  });
});
