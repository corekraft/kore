import { describe, expect, it } from "vitest";
import {
  auditDeviceFound,
  auditHas,
  claimVerdict,
  execMarker,
  externalSecretManifest,
  newSuborg,
  newSuborgAbsentGaps,
  proofLabel,
  podExecArgs,
  podInput,
  preflightGaps,
  proofSuborgs,
  readOperatorToken,
  kvMount,
  suborgNamespace,
  suborgSecretPath,
  suborgStore,
} from "./suborg-openbao-proof.live.js";

const token = "hvs.CAESIExampleOnlyNotARealToken";

describe("readOperatorToken", () => {
  it("reads the short-lived token from the first line of stdin, trimmed", () => {
    expect(readOperatorToken(`${token}\n`)).toBe(token);
  });

  it("fails closed, naming generate-root and stdin, when stdin is empty", () => {
    expect(() => readOperatorToken("")).toThrow(/generate-root/);
    expect(() => readOperatorToken("")).toThrow(/stdin/);
  });

  it("fails closed when stdin holds only whitespace", () => {
    expect(() => readOperatorToken("  \n\t\n")).toThrow(/stdin/);
  });
});

describe("podExecArgs and podInput", () => {
  it("never puts the operator token in argv, only in the stdin the pod reads", () => {
    const args = podExecArgs(["--context", "kore-local"], "bao status");
    expect(args.join(" ")).not.toContain(token);
    expect(podInput(token)).toBe(`${token}\n`);
  });

  it("reads the token from stdin inside the pod and exports it there only", () => {
    const args = podExecArgs(["--context", "kore-local"], "bao status");
    expect(args).toEqual(
      expect.arrayContaining(["exec", "-i", "openbao-0", "--container"]),
    );
    const script = args[args.length - 1];
    expect(script).toContain("read -r VAULT_TOKEN");
    expect(script).toContain("export VAULT_TOKEN");
    expect(script).toContain("bao status");
  });

  it("streams each further value on its own stdin line after the token", () => {
    expect(podInput(token, ["value-one", "value-two"])).toBe(
      `${token}\nvalue-one\nvalue-two\n`,
    );
  });

  it("names the context it is given, never the current one", () => {
    const args = podExecArgs(["--context", "kore-local"], "bao status");
    expect(args.slice(0, 2)).toEqual(["--context", "kore-local"]);
  });

  it("names the openbao namespace before exec, so the pod is never looked up in the context's default namespace", () => {
    const args = podExecArgs(["--context", "kore-local"], "bao status");
    const namespaceAt = args.indexOf("--namespace");
    expect(namespaceAt).toBeGreaterThan(-1);
    expect(args[namespaceAt + 1]).toBe("openbao");
    expect(namespaceAt).toBeLessThan(args.indexOf("exec"));
  });
});

const ready = {
  tokenPresent: true,
  newSuborgRecord: true,
  readerAccounts: proofSuborgs.map((name) => suborgNamespace(name)),
  tokenLookup: { code: 0, stdout: `${execMarker}\n{}`, stderr: "" },
  openbao: {
    roleFound: true,
    kvMountFound: true,
    auditDeviceFound: true,
    kubernetesAuthFound: true,
  },
};

const auditGapOwner = /openbao component's server configuration owns the gap/;

describe("preflightGaps", () => {
  it("names no gap when every prerequisite is present", () => {
    expect(preflightGaps(ready)).toEqual([]);
  });

  it("names the missing audit device and the owner of its audit block", () => {
    const gaps = preflightGaps({
      ...ready,
      openbao: { ...ready.openbao, auditDeviceFound: false },
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/audit device/);
    expect(gaps[0]).toMatch(/`audit` block/);
    expect(gaps[0]).toMatch(auditGapOwner);
    expect(gaps[0]).toMatch(/ADR 0167/);
  });

  it("names the missing operator token and how to make one", () => {
    const gaps = preflightGaps({ ...ready, tokenPresent: false });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/operator token/);
    expect(gaps[0]).toMatch(/generate-root/);
    expect(gaps[0]).toMatch(/stdin/);
  });

  it("names the missing reader ServiceAccount as owned by #1595", () => {
    const gaps = preflightGaps({
      ...ready,
      readerAccounts: [suborgNamespace("proof-one")],
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/kore-secret-reader/);
    expect(gaps[0]).toMatch(/#1595/);
    expect(gaps[0]).toContain(suborgNamespace("proof-two"));
  });

  it("names the missing kore-suborgs role as OpenTofu's, under ADR 0212", () => {
    const gaps = preflightGaps({
      ...ready,
      openbao: { ...ready.openbao, roleFound: false },
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/kore-suborgs/);
    expect(gaps[0]).toMatch(/OpenTofu/);
    expect(gaps[0]).toMatch(/ADR 0212/);
  });

  it("names the missing KV mount, which the server configuration does not create", () => {
    const gaps = preflightGaps({
      ...ready,
      openbao: { ...ready.openbao, kvMountFound: false },
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/kore-suborgs\//);
    expect(gaps[0]).toMatch(/server configuration/);
    expect(gaps[0]).toMatch(/OpenTofu/);
    expect(gaps[0]).toMatch(
      /Suborg secrets live in their own KV mount kore-suborgs, and the live proof reads <name>\/proof in it/,
    );
    expect(gaps[0]).toMatch(
      /https:\/\/github\.com\/corekraft\/kore\/blob\/main\/docs\/domains\/secrets\/decisions\/0390-suborg-secrets-live-in-their-own-kv-mount-kore-suborgs-and-the-live-proof-reads-name-proof-in-it\.md/,
    );
    expect(gaps[0]).toMatch(
      /Switch platform-secrets to OpenBao on vps through a provider value behind a dark flag \(https:\/\/github\.com\/corekraft\/kore\/issues\/1595\)/,
    );
    expect(gaps[0]).not.toMatch(/#1595/);
    expect(gaps[0]).not.toMatch(/no owner/);
  });

  it("names the missing proof-three record in the throwaway copy", () => {
    const gaps = preflightGaps({ ...ready, newSuborgRecord: false });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toContain(newSuborg);
    expect(gaps[0]).toMatch(/throwaway copy/);
  });
});

describe("externalSecretManifest", () => {
  it("reads one key through the suborg's own store and names no other store", () => {
    const manifest = externalSecretManifest({
      suborg: "proof-one",
      name: "proof-own",
      key: suborgSecretPath("proof-one"),
    });
    expect(manifest).toContain("kind: ExternalSecret");
    expect(manifest).toContain(`namespace: ${suborgNamespace("proof-one")}`);
    expect(manifest).toContain(`name: ${suborgStore("proof-one")}`);
    expect(manifest).toContain("kind: ClusterSecretStore");
    expect(manifest).toContain(`key: ${suborgSecretPath("proof-one")}`);
    expect(manifest).toContain("platform.kore.dev/proof: suborg-openbao");
    expect(proofLabel).toBe("platform.kore.dev/proof=suborg-openbao");
    expect(manifest).not.toContain(suborgStore("proof-two"));
  });

  it("builds the refused probe as written, so the store and the policy are what refuse it", () => {
    const manifest = externalSecretManifest({
      suborg: "proof-one",
      name: "proof-refused",
      key: suborgSecretPath("proof-two"),
    });
    expect(manifest).toContain(`name: ${suborgStore("proof-one")}`);
    expect(manifest).toContain(`key: ${suborgSecretPath("proof-two")}`);
  });
});

describe("newSuborgAbsentGaps", () => {
  it("names no gap when proof-three is not composed yet", () => {
    expect(
      newSuborgAbsentGaps({ namespaceFound: false, storeFound: false }),
    ).toEqual([]);
  });

  it("refuses a run that starts after proof-three is already composed, naming the order to run in", () => {
    const gaps = newSuborgAbsentGaps({
      namespaceFound: true,
      storeFound: false,
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toContain(suborgNamespace(newSuborg));
    expect(gaps[0]).toMatch(
      /converge the copy without proof-three first, then add its record and start the run, which composes it/,
    );
  });

  it("refuses a run whose proof-three store already exists", () => {
    const gaps = newSuborgAbsentGaps({
      namespaceFound: false,
      storeFound: true,
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toContain(suborgStore(newSuborg));
  });
});

describe("auditDeviceFound", () => {
  it("finds the file audit device the server configuration declares", () => {
    expect(
      auditDeviceFound(JSON.stringify({ "file/": { type: "file" } })),
    ).toBe(true);
  });

  it("finds no audit device when none is enabled", () => {
    expect(auditDeviceFound("{}")).toBe(false);
  });

  it("treats an answer it cannot read as no audit device", () => {
    expect(auditDeviceFound("not json")).toBe(false);
  });
});

describe("names", () => {
  it("names a suborg's namespace <name>, where its kore-secret-reader sits", () => {
    expect(suborgNamespace("proof-one")).toBe("proof-one");
  });

  it("reads and writes the proof in the kore-suborgs mount at <name>/proof", () => {
    expect(kvMount).toBe("kore-suborgs");
    expect(`${kvMount}/data/${suborgSecretPath("proof-one")}`).toBe(
      "kore-suborgs/data/proof-one/proof",
    );
  });

  it("names a suborg's store suborg-<name>, as ADR 0183 does", () => {
    expect(suborgStore("proof-one")).toBe("suborg-proof-one");
  });

  it("keeps each suborg's secret under its own name, as ADR 0167 does", () => {
    expect(suborgSecretPath("proof-two")).toBe("proof-two/proof");
  });
});

describe("claimVerdict", () => {
  it("is pending until a check has run", () => {
    expect(claimVerdict(undefined)).toBe("pending");
  });

  it("passes only when every check holds", () => {
    expect(claimVerdict([{ holds: true }, { holds: true }])).toBe("pass");
  });

  it("fails when any check does not hold", () => {
    expect(claimVerdict([{ holds: true }, { holds: false }])).toBe("fail");
  });

  it("fails an empty set of checks rather than passing it", () => {
    expect(claimVerdict([])).toBe("fail");
  });
});

describe("auditHas", () => {
  const denied = JSON.stringify({
    type: "response",
    request: { path: "kore-suborgs/data/proof-two/proof", operation: "read" },
    error: "1 error occurred: permission denied",
  });
  const allowed = JSON.stringify({
    type: "response",
    request: { path: "kore-suborgs/data/proof-one/proof", operation: "read" },
  });
  const seeded = JSON.stringify({
    type: "response",
    request: { path: "kore-suborgs/data/proof-one/proof", operation: "update" },
  });

  it("finds the denied request on the path it names", () => {
    expect(
      auditHas(`${allowed}\n${denied}\n`, {
        path: "kore-suborgs/data/proof-two/proof",
        denied: true,
        operation: "read",
      }),
    ).toBe(true);
  });

  it("does not count an allowed request as denied", () => {
    expect(
      auditHas(`${allowed}\n`, {
        path: "kore-suborgs/data/proof-one/proof",
        denied: true,
        operation: "read",
      }),
    ).toBe(false);
  });

  it("does not count a write to the path as the read the claim names", () => {
    expect(
      auditHas(`${seeded}\n`, {
        path: "kore-suborgs/data/proof-one/proof",
        denied: false,
        operation: "read",
      }),
    ).toBe(false);
  });

  it("ignores lines that are not JSON rather than failing the proof on them", () => {
    expect(
      auditHas(`not json\n${allowed}\n`, {
        path: "kore-suborgs/data/proof-one/proof",
        denied: false,
        operation: "read",
      }),
    ).toBe(true);
  });
});
