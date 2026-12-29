import { describe, expect, test } from "vitest";
import { checkPreflight } from "./openbao-local-chain-preflight.js";

const bothOn = {
  name: "local",
  features: { openbao: true, "openbao-operator-login": true },
};

describe("checkPreflight", () => {
  test("accepts the context k3d-kore-local with both flags on", () => {
    expect(() => checkPreflight(bothOn, "k3d-kore-local")).not.toThrow();
  });

  test("refuses another context, names the one the chain runs on, and says nothing changed", () => {
    expect(() => checkPreflight(bothOn, "k3d-other")).toThrow(
      "The current kube context is k3d-other, and the chain runs only on k3d-kore-local. Nothing is changed. Run kubectl config use-context k3d-kore-local, then run the chain again.",
    );
  });

  test("refuses when the openbao flag is off, and names the flag and the environment", () => {
    const environment = {
      name: "local",
      features: { openbao: false, "openbao-operator-login": true },
    };

    expect(() => checkPreflight(environment, "k3d-kore-local")).toThrow(
      "The flag openbao is off in environment local, so the chain changes nothing.",
    );
  });

  test("refuses when the openbao-operator-login flag is off", () => {
    const environment = {
      name: "local",
      features: { openbao: true, "openbao-operator-login": false },
    };

    expect(() => checkPreflight(environment, "k3d-kore-local")).toThrow(
      "The flag openbao-operator-login is off in environment local",
    );
  });

  test("refuses when a flag is not in the environment at all", () => {
    expect(() => checkPreflight({ name: "local" }, "k3d-kore-local")).toThrow(
      "The flag openbao is off in environment local",
    );
  });

  test("checks the context before the flags, so a wrong context is named first", () => {
    const off = { name: "local", features: {} };

    expect(() => checkPreflight(off, "k3d-other")).toThrow(
      "The current kube context is k3d-other",
    );
  });
});
