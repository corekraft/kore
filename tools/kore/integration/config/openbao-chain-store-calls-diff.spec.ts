import { describe, expect, test } from "vitest";
import { callDifference } from "./openbao-chain-store-calls-diff.js";

describe("callDifference: the kubectl calls the test expected against the calls that ran", () => {
  test("gives no line when the calls ran as expected", () => {
    expect(callDifference(["get", "create"], ["get", "create"])).toEqual([]);
  });

  test("marks an expected call that did not run with a minus sign, in its place", () => {
    expect(callDifference(["get", "create", "delete"], ["get", "delete"])).toEqual(
      ["- create"],
    );
  });

  test("marks a call that ran but was not expected with a plus sign, in its place", () => {
    expect(
      callDifference(["get", "delete"], ["get", "create", "delete"]),
    ).toEqual(["+ create"]);
  });

  test("names the extra calls of a longer run, each where it ran, and keeps the order", () => {
    expect(
      callDifference(
        ["login", "policy", "revoke"],
        ["login", "token", "policy", "exec", "revoke", "get"],
      ),
    ).toEqual(["+ token", "+ exec", "+ get"]);
  });
});
