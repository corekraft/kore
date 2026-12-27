import { beforeEach, describe, expect, it, vi } from "vitest";
import { bao, type Scope } from "./suborg-openbao-cluster.live.js";
import { configSnapshot } from "./suborg-openbao-state.live.js";

vi.mock("./suborg-openbao-cluster.live.js", () => ({
  bao: vi.fn(),
  kubectl: vi.fn(),
}));

vi.mock("./suborg-openbao-proof.live.js", () => ({
  kvMount: "secret",
  newSuborg: "proof-three",
  proofLabel: "platform.kore.dev/proof=suborg-openbao",
  proofSuborgs: ["proof-one", "proof-two"],
  suborgSecretPath: (name: string) => `${name}/proof`,
}));

vi.mock("./suborg-openbao-snapshot.live.js", () => ({
  policyList: { command: "bao policy list -format=json", kind: "policy" },
  roleList: {
    command: "bao list -format=json auth/kubernetes/role",
    kind: "Kubernetes-auth role",
  },
  policyNamesFrom: (listJson: string): string[] => JSON.parse(listJson),
  roleNamesFrom: (listJson: string): string[] => JSON.parse(listJson),
}));

type Reply = { code?: number; stdout?: string; stderr?: string } | Error;

const scope: Scope = {
  runner: { run: vi.fn() },
  base: [],
  token: "stub-token",
};

function answerOpenbao(replies: Record<string, Reply>): void {
  vi.mocked(bao).mockImplementation(async (_scope, command) => {
    const reply = replies[command];
    if (reply === undefined) {
      throw new Error(`the stub OpenBao has no reply for: ${command}`);
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return {
      code: reply.code ?? 0,
      stdout: reply.stdout ?? "",
      stderr: reply.stderr ?? "",
    };
  });
}

function snapshotOf(replies: Record<string, Reply>): Promise<string> {
  answerOpenbao(replies);
  return configSnapshot(scope);
}

function roleRead(data: Record<string, unknown>, requestId: string): Reply {
  return {
    stdout: JSON.stringify({
      request_id: requestId,
      lease_id: "",
      renewable: false,
      lease_duration: 0,
      data,
      wrap_info: null,
      warnings: null,
      auth: null,
    }),
  };
}

const roleReadCommand =
  "bao read -format=json auth/kubernetes/role/kore-suborgs";

function healthy(requestId: string): Record<string, Reply> {
  return {
    "bao policy list -format=json": { stdout: '["default","kore-suborgs"]' },
    "bao policy read -format=json default": {
      stdout: '{"name":"default","rules":"path \\"sys/*\\" {}"}',
    },
    "bao policy read -format=json kore-suborgs": {
      stdout: '{"name":"kore-suborgs","rules":"path \\"secret/data/*\\" {}"}',
    },
    "bao list -format=json auth/kubernetes/role": {
      stdout: '["kore-suborgs"]',
    },
    [roleReadCommand]: roleRead(
      { bound_service_account_names: ["kore-secret-reader"] },
      requestId,
    ),
    "bao auth list -format=json": {
      stdout: '{"kubernetes/":{"type":"kubernetes"}}',
    },
    "bao secrets list -format=json": { stdout: '{"secret/":{"type":"kv"}}' },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("configSnapshot is the same while OpenBao is unchanged", () => {
  it("takes the same snapshot twice, though each role read carries a new request_id", async () => {
    expect(await snapshotOf(healthy("req-1"))).toBe(
      await snapshotOf(healthy("req-2")),
    );
  });

  it("keeps a role's data, and leaves its response envelope and request_id out", async () => {
    const snapshot = await snapshotOf(healthy("req-1"));
    expect(snapshot).toContain(
      '{"bound_service_account_names":["kore-secret-reader"]}',
    );
    expect(snapshot).not.toContain("req-1");
  });

  it("reads an empty list of Kubernetes-auth roles as none, not as a failure", async () => {
    const snapshot = await snapshotOf({
      ...healthy("req-1"),
      "bao list -format=json auth/kubernetes/role": {
        code: 2,
        stderr: "No value found at auth/kubernetes/role/",
      },
    });
    expect(snapshot).not.toContain(roleReadCommand);
    expect(snapshot).toContain("bao auth list -format=json");
  });
});

describe("configSnapshot changes when the configuration does", () => {
  it("changes when a Kubernetes-auth role other than kore-suborgs is added, with its own body", async () => {
    const withSuborgRole = {
      ...healthy("req-1"),
      "bao list -format=json auth/kubernetes/role": {
        stdout: '["kore-suborgs","proof-three"]',
      },
      "bao read -format=json auth/kubernetes/role/proof-three": roleRead(
        { bound_service_account_names: ["kore-secret-reader"] },
        "req-3",
      ),
    };
    expect(await snapshotOf(withSuborgRole)).not.toBe(
      await snapshotOf(healthy("req-1")),
    );
  });

  it("changes when the data of a Kubernetes-auth role changes, not only its name", async () => {
    const rebound = {
      ...healthy("req-1"),
      [roleReadCommand]: roleRead(
        { bound_service_account_names: ["kore-secret-reader", "intruder"] },
        "req-1",
      ),
    };
    expect(await snapshotOf(rebound)).not.toBe(
      await snapshotOf(healthy("req-1")),
    );
  });

  it("changes when a secrets mount is added", async () => {
    const mounted = {
      ...healthy("req-1"),
      "bao secrets list -format=json": {
        stdout: '{"secret/":{"type":"kv"},"proof-three/":{"type":"kv"}}',
      },
    };
    expect(await snapshotOf(mounted)).not.toBe(
      await snapshotOf(healthy("req-1")),
    );
  });

  it("changes when a policy's body changes under the same name", async () => {
    const rewritten = {
      ...healthy("req-1"),
      "bao policy read -format=json kore-suborgs": {
        stdout: '{"name":"kore-suborgs","rules":"path \\"secret/*\\" {}"}',
      },
    };
    expect(await snapshotOf(rewritten)).not.toBe(
      await snapshotOf(healthy("req-1")),
    );
  });
});

describe("configSnapshot fails closed on the lists", () => {
  it("fails with the cause and a remedy when the policy list cannot be read", async () => {
    const failure = snapshotOf({
      ...healthy("req-1"),
      "bao policy list -format=json": {
        code: 2,
        stderr: "Code: 503. Errors:\n\n* Vault is sealed",
      },
    });
    await expect(failure).rejects.toThrow(
      /bao policy list -format=json failed/,
    );
    await expect(failure).rejects.toThrow(/Vault is sealed/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });

  it("fails with the cause and a remedy when the Kubernetes-auth role list cannot be read for another reason", async () => {
    const failure = snapshotOf({
      ...healthy("req-1"),
      "bao list -format=json auth/kubernetes/role": {
        code: 2,
        stderr: "Code: 403. Errors:\n\n* permission denied",
      },
    });
    await expect(failure).rejects.toThrow(/auth\/kubernetes\/role failed/);
    await expect(failure).rejects.toThrow(/permission denied/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });

  it("fails, naming the command and its cause, when the auth method list fails", async () => {
    const failure = snapshotOf({
      ...healthy("req-1"),
      "bao auth list -format=json": {
        code: 2,
        stderr: "Code: 403. permission denied",
      },
    });
    await expect(failure).rejects.toThrow(/bao auth list -format=json failed/);
  });

  it("fails, naming the command, when the secrets list fails", async () => {
    const failure = snapshotOf({
      ...healthy("req-1"),
      "bao secrets list -format=json": {
        code: 2,
        stderr: "Code: 403. permission denied",
      },
    });
    await expect(failure).rejects.toThrow(
      /bao secrets list -format=json failed/,
    );
  });
});

describe("configSnapshot fails closed on the reads", () => {
  it("fails, naming the command and its cause, when a policy read fails rather than snapshotting its error", async () => {
    const failure = snapshotOf({
      ...healthy("req-1"),
      "bao policy read -format=json kore-suborgs": {
        code: 1,
        stderr: "Code: 403. Errors:\n\n* permission denied",
      },
    });
    await expect(failure).rejects.toThrow(
      /bao policy read -format=json kore-suborgs failed/,
    );
    await expect(failure).rejects.toThrow(/permission denied/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });

  it("fails, naming the role, when a Kubernetes-auth role read fails", async () => {
    const failure = snapshotOf({
      ...healthy("req-1"),
      [roleReadCommand]: {
        code: 2,
        stderr: "Code: 503. Errors:\n\n* Vault is sealed",
      },
    });
    await expect(failure).rejects.toThrow(
      /auth\/kubernetes\/role\/kore-suborgs failed/,
    );
    await expect(failure).rejects.toThrow(/Vault is sealed/);
  });

  it("fails when a role read does not answer with JSON data, rather than snapshotting its text", async () => {
    const failure = snapshotOf({
      ...healthy("req-1"),
      [roleReadCommand]: { stdout: "not json" },
    });
    await expect(failure).rejects.toThrow(/did not print a JSON response/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });
});
