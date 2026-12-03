import { describe, expect, it } from "vitest";
import { cleanup, configSnapshot } from "./suborg-openbao-state.live.js";
import {
  type Reply,
  answers,
  fakeCluster,
  kube,
  openbao,
  scopeFor,
  scriptsOf,
} from "./suborg-openbao-cluster-support.js";
import { proofLabel } from "./suborg-openbao-proof.live.js";

const healthy: Record<string, Reply> = {
  "bao policy list -format=json": { stdout: '["default","kore-suborgs"]' },
  "bao policy read -format=json default": {
    stdout: '{"name":"default","rules":"path \\"sys/*\\" {}"}',
  },
  "bao policy read -format=json kore-suborgs": {
    stdout: '{"name":"kore-suborgs","rules":"path \\"secret/data/*\\" {}"}',
  },
  "bao list -format=json auth/kubernetes/role": { stdout: '["kore-suborgs"]' },
  "bao read -format=json auth/kubernetes/role/kore-suborgs": {
    stdout: '{"bound_service_account_names":["suborg-reader"]}',
  },
  "bao auth list -format=json": {
    stdout: '{"kubernetes/":{"type":"kubernetes"}}',
  },
  "bao secrets list -format=json": { stdout: '{"secret/":{"type":"kv"}}' },
};

function snapshotOf(replies: Record<string, Reply>): Promise<string> {
  const { runner } = fakeCluster(openbao(replies));
  return configSnapshot(scopeFor(runner));
}

describe("configSnapshot covers what composing a suborg must not change", () => {
  it("takes the same snapshot twice while OpenBao is unchanged", async () => {
    expect(await snapshotOf(healthy)).toBe(await snapshotOf(healthy));
  });

  it("changes when a Kubernetes-auth role other than kore-suborgs is added, with its own body", async () => {
    const withSuborgRole = {
      ...healthy,
      "bao list -format=json auth/kubernetes/role": {
        stdout: '["kore-suborgs","proof-three"]',
      },
      "bao read -format=json auth/kubernetes/role/proof-three": {
        stdout: '{"bound_service_account_names":["suborg-reader"]}',
      },
    };
    expect(await snapshotOf(withSuborgRole)).not.toBe(
      await snapshotOf(healthy),
    );
  });

  it("changes when the body of a Kubernetes-auth role changes, not only its name", async () => {
    const rebound = {
      ...healthy,
      "bao read -format=json auth/kubernetes/role/kore-suborgs": {
        stdout: '{"bound_service_account_names":["suborg-reader","intruder"]}',
      },
    };
    expect(await snapshotOf(rebound)).not.toBe(await snapshotOf(healthy));
  });

  it("changes when a secrets mount is added", async () => {
    const mounted = {
      ...healthy,
      "bao secrets list -format=json": {
        stdout: '{"secret/":{"type":"kv"},"proof-three/":{"type":"kv"}}',
      },
    };
    expect(await snapshotOf(mounted)).not.toBe(await snapshotOf(healthy));
  });

  it("changes when a policy's body changes under the same name", async () => {
    const rewritten = {
      ...healthy,
      "bao policy read -format=json kore-suborgs": {
        stdout: '{"name":"kore-suborgs","rules":"path \\"secret/*\\" {}"}',
      },
    };
    expect(await snapshotOf(rewritten)).not.toBe(await snapshotOf(healthy));
  });

  it("reads an empty list of Kubernetes-auth roles as none, not as a failure", async () => {
    const noRoles = {
      ...healthy,
      "bao list -format=json auth/kubernetes/role": {
        code: 2,
        stderr: "No value found at auth/kubernetes/role/",
      },
    };
    const snapshot = await snapshotOf(noRoles);
    expect(snapshot).not.toContain("auth/kubernetes/role/kore-suborgs");
    expect(snapshot).toContain("bao auth list -format=json");
  });
});

describe("configSnapshot fails closed with a remedy", () => {
  it("fails with the cause and a remedy when the policy list cannot be read", async () => {
    const failure = snapshotOf({
      ...healthy,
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
      ...healthy,
      "bao list -format=json auth/kubernetes/role": {
        code: 2,
        stderr: "Code: 403. Errors:\n\n* permission denied",
      },
    });
    await expect(failure).rejects.toThrow(/auth\/kubernetes\/role failed/);
    await expect(failure).rejects.toThrow(/permission denied/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });

  it("refuses a Kubernetes-auth role name it cannot read safely", async () => {
    await expect(
      snapshotOf({
        ...healthy,
        "bao list -format=json auth/kubernetes/role": {
          stdout: '["bad;rm -rf"]',
        },
      }),
    ).rejects.toThrow(/role name/);
  });
});

const proofValues = [
  "bao kv metadata delete -mount=secret proof-one/proof",
  "bao kv metadata delete -mount=secret proof-two/proof",
  "bao kv metadata delete -mount=secret proof-three/proof",
];

const revoke = "bao token revoke -self";

function cleanupAnswer(
  overrides: Record<string, Reply> = {},
  kubeDelete: Reply = {},
) {
  return answers(
    kube((joined) =>
      joined.includes("delete externalsecret") ? kubeDelete : undefined,
    ),
    openbao({
      ...Object.fromEntries(proofValues.map((script) => [script, {}])),
      [revoke]: {},
      ...overrides,
    }),
  );
}

describe("cleanup removes what the proof made, and revokes the token last", () => {
  it("deletes the proof's objects and every proof value, revokes the token last, and reports nothing left behind", async () => {
    const { runner, calls } = fakeCluster(cleanupAnswer());
    expect(await cleanup(scopeFor(runner))).toEqual([]);
    expect(scriptsOf(calls)).toEqual([...proofValues, revoke]);
    const deletion = calls.find((call) => call.args.includes("delete"));
    expect(deletion?.args.slice(-6)).toEqual([
      "delete",
      "externalsecret,secret",
      "-A",
      "-l",
      proofLabel,
      "--ignore-not-found",
    ]);
  });
});

describe("cleanup reports what it could not remove, and never throws", () => {
  it("still removes the proof values and revokes the token when deleting the objects fails, and reports the objects as left", async () => {
    const { runner, calls } = fakeCluster(
      cleanupAnswer(
        {},
        { code: 1, stderr: "Error from server (Forbidden): forbidden" },
      ),
    );
    const leftovers = await cleanup(scopeFor(runner));
    expect(leftovers).toHaveLength(1);
    expect(leftovers[0]).toMatch(/objects were not deleted/);
    expect(leftovers[0]).toMatch(/Forbidden/);
    expect(scriptsOf(calls)).toEqual([...proofValues, revoke]);
  });

  it("reports a proof value it cannot remove, with its path and the command to remove it by hand", async () => {
    const { runner, calls } = fakeCluster(
      cleanupAnswer({
        "bao kv metadata delete -mount=secret proof-two/proof": {
          code: 1,
          stderr: "Code: 403. Errors:\n\n* permission denied",
        },
      }),
    );
    const leftovers = await cleanup(scopeFor(runner));
    expect(leftovers).toHaveLength(1);
    expect(leftovers[0]).toMatch(/secret\/proof-two\/proof/);
    expect(leftovers[0]).toMatch(/bao kv metadata delete/);
    expect(scriptsOf(calls)).toContain(revoke);
  });

  it("counts a proof value that is already gone as removed", async () => {
    const { runner } = fakeCluster(
      cleanupAnswer({
        "bao kv metadata delete -mount=secret proof-one/proof": {
          code: 1,
          stderr: "No value found at secret/metadata/proof-one/proof",
        },
      }),
    );
    expect(await cleanup(scopeFor(runner))).toEqual([]);
  });

  it("reports a token it cannot revoke, and names the command to run by hand", async () => {
    const { runner } = fakeCluster(
      cleanupAnswer({
        [revoke]: { code: 1, stderr: "Code: 403. permission denied" },
      }),
    );
    const leftovers = await cleanup(scopeFor(runner));
    expect(leftovers).toHaveLength(1);
    expect(leftovers[0]).toMatch(/was not revoked/);
    expect(leftovers[0]).toContain("bao token revoke -self");
  });
});

describe("cleanup never throws", () => {
  it("never throws when the runner fails outright, so a failing cleanup cannot hide the run's own failure", async () => {
    const { runner, calls } = fakeCluster(
      answers(
        kube(() => new Error("spawn kubectl ENOENT")),
        openbao({
          "bao kv metadata delete -mount=secret proof-one/proof": new Error(
            "socket hang up",
          ),
          "bao kv metadata delete -mount=secret proof-two/proof": {},
          "bao kv metadata delete -mount=secret proof-three/proof": {},
          [revoke]: new Error("socket hang up"),
        }),
      ),
    );
    const leftovers = await cleanup(scopeFor(runner));
    expect(leftovers).toHaveLength(3);
    expect(scriptsOf(calls)).toEqual([...proofValues, revoke]);
  });
});
