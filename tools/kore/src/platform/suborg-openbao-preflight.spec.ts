import { describe, expect, it } from "vitest";
import {
  execMarker,
  podExecArgs,
  preflightGaps,
  proofSuborgs,
  suborgNamespace,
  tokenLookupCommand,
  tokenLookupGap,
} from "./suborg-openbao-proof.live.js";

const token = "hvs.CAESIExampleOnlyNotARealToken";
const reached = `${execMarker}\n`;

describe("tokenLookupCommand", () => {
  it("marks that the pod's shell was reached before bao looks up the token", () => {
    expect(tokenLookupCommand.startsWith(`echo ${execMarker};`)).toBe(true);
    expect(tokenLookupCommand).toMatch(/bao token lookup/);
  });

  it("never names the token: the lookup reads it from VAULT_TOKEN, which comes from stdin", () => {
    expect(tokenLookupCommand).not.toContain(token);
    expect(podExecArgs([], tokenLookupCommand)).not.toContain(token);
  });
});

describe("tokenLookupGap", () => {
  it("names no gap when the exec reached the pod and OpenBao accepted the token", () => {
    expect(
      tokenLookupGap({ code: 0, stdout: `${reached}{}`, stderr: "" }),
    ).toBeUndefined();
  });

  it("names a failed exec as its own gap, with kubectl's cause, never as a refused token", () => {
    const gap = tokenLookupGap({
      code: 1,
      stdout: "",
      stderr: 'Error from server (NotFound): pods "openbao-0" not found\n',
    });
    expect(gap).toMatch(/could not exec into openbao-0/);
    expect(gap).toContain('pods "openbao-0" not found');
    expect(gap).not.toMatch(/refused the operator token/);
  });

  it("names a refused token as its own gap, saying to make a fresh one, never as a failed exec", () => {
    const gap = tokenLookupGap({
      code: 2,
      stdout: reached,
      stderr:
        "Error looking up token: Error making API request.\n\nCode: 403. Errors:\n\n* permission denied\n",
    });
    expect(gap).toMatch(/refused the operator token/);
    expect(gap).toMatch(/generate-root/);
    expect(gap).not.toMatch(/could not exec/);
  });

  it("names an OpenBao that did not answer the lookup, with its cause, as neither a failed exec nor a refused token", () => {
    const gap = tokenLookupGap({
      code: 2,
      stdout: reached,
      stderr:
        "Error looking up token: Code: 503. Errors:\n\n* Vault is sealed\n",
    });
    expect(gap).toMatch(/did not answer the token lookup/);
    expect(gap).toContain("Vault is sealed");
    expect(gap).not.toMatch(/refused the operator token|could not exec/);
  });
});

describe("preflightGaps, token lookup first", () => {
  const ready = {
    tokenPresent: true,
    newSuborgRecord: true,
    readerAccounts: proofSuborgs.map((name) => suborgNamespace(name)),
    tokenLookup: { code: 0, stdout: `${reached}{}`, stderr: "" },
    openbao: {
      roleFound: true,
      kvMountFound: true,
      auditDeviceFound: true,
      kubernetesAuthFound: true,
    },
  };
  const nothingInOpenbao = {
    roleFound: false,
    kvMountFound: false,
    auditDeviceFound: false,
    kubernetesAuthFound: false,
  };

  it("names only the failed exec, not a missing role, mount or audit device, when the pod could not be reached", () => {
    const gaps = preflightGaps({
      ...ready,
      tokenLookup: {
        code: 1,
        stdout: "",
        stderr: "error: unable to upgrade connection: container not found",
      },
      openbao: nothingInOpenbao,
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/could not exec into openbao-0/);
  });

  it("names only the refused token, not a missing role, mount or audit device, when OpenBao refused it", () => {
    const gaps = preflightGaps({
      ...ready,
      tokenLookup: {
        code: 2,
        stdout: reached,
        stderr: "Code: 403. Errors:\n\n* permission denied",
      },
      openbao: nothingInOpenbao,
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/refused the operator token/);
  });

  it("fails closed, naming that the OpenBao checks never ran, when the lookup passed but they are missing", () => {
    const gaps = preflightGaps({ ...ready, openbao: undefined });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(
      /role, the Kubernetes auth method, the KV mount and the audit device were not checked/,
    );
  });

  it("does not look at OpenBao's answer when no token arrived on stdin", () => {
    const gaps = preflightGaps({
      ...ready,
      tokenPresent: false,
      tokenLookup: { code: 2, stdout: reached, stderr: "permission denied" },
      openbao: undefined,
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/no operator token on stdin/);
  });
});
