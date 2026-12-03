import { describe, expect, it } from "vitest";
import {
  kubernetesAuthFound,
  policyNamesFrom,
  roleNamesFrom,
} from "./suborg-openbao-snapshot.live.js";

describe("kubernetesAuthFound", () => {
  it("finds the Kubernetes auth method mounted at kubernetes/", () => {
    expect(
      kubernetesAuthFound(
        JSON.stringify({ "kubernetes/": { type: "kubernetes" } }),
      ),
    ).toBe(true);
  });

  it("finds none when only the token method is enabled", () => {
    expect(
      kubernetesAuthFound(JSON.stringify({ "token/": { type: "token" } })),
    ).toBe(false);
  });

  it("does not take another method mounted at kubernetes/ for the Kubernetes auth method", () => {
    expect(
      kubernetesAuthFound(
        JSON.stringify({ "kubernetes/": { type: "approle" } }),
      ),
    ).toBe(false);
  });

  it("treats an answer it cannot read as no auth method", () => {
    expect(kubernetesAuthFound("not json")).toBe(false);
  });
});

describe("roleNamesFrom", () => {
  it("reads the role names from bao list's JSON array", () => {
    expect(roleNamesFrom('["kore-suborgs","proof-three"]')).toEqual([
      "kore-suborgs",
      "proof-three",
    ]);
  });

  it("refuses a role name with a character the pod shell could read as a command", () => {
    expect(() => roleNamesFrom('["bad;rm -rf"]')).toThrow(/role name/);
  });

  it("fails on output that is not a JSON array, naming the listing and how to fix it", () => {
    expect(() => roleNamesFrom("not json")).toThrow(/auth\/kubernetes\/role/);
    expect(() => roleNamesFrom("not json")).toThrow(/run the proof again/);
  });
});

describe("policyNamesFrom", () => {
  it("reads the policy names from bao policy list's JSON array", () => {
    expect(policyNamesFrom('["default","root","kore-suborgs"]')).toEqual([
      "default",
      "root",
      "kore-suborgs",
    ]);
  });

  it("refuses a name with a character the pod shell could read as a command", () => {
    expect(() => policyNamesFrom('["bad;rm -rf"]')).toThrow(/policy name/);
    expect(() => policyNamesFrom('["bad name"]')).toThrow(/policy name/);
  });

  it("fails on output that is not a JSON array of names, rather than snapshotting nothing", () => {
    expect(() => policyNamesFrom("not json")).toThrow(/policy list/);
    expect(() => policyNamesFrom('{"a":1}')).toThrow(/policy list/);
  });

  it("tells the operator to fix the listing and run the proof again", () => {
    expect(() => policyNamesFrom("not json")).toThrow(/run the proof again/);
  });
});
