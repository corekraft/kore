import { expect, test } from "vitest";
import { koreLocalSubstrateErrors } from "./kore-local-substrate.js";
import type { Repository } from "./types.js";

const koreLocal = {
  name: "local",
  provider: "k3d",
  k3d: { clusterName: "kore-local" },
};

const otherLocal = {
  name: "local",
  provider: "k3d",
  k3d: { clusterName: "kore-other" },
};

const substrateOn = { "agent-substrate": true, "agent-runtime-service": true };

function repository(
  environment: Record<string, unknown>,
  features: Record<string, boolean> = {},
): Repository {
  return { environment: { ...environment, features } } as unknown as Repository;
}

const refusalFor = (flag: string, cluster: string) =>
  `flag ${flag} is on in the local environment, but its k3d cluster is ${cluster}; only the kore-local cluster takes ${flag}. To fix: turn ${flag} off in the local overlay, or name the cluster kore-local.`;

test("with both flags off, the check names nothing in a local cluster of any name", () => {
  expect(koreLocalSubstrateErrors(repository(otherLocal))).toEqual([]);
  expect(koreLocalSubstrateErrors(repository(koreLocal))).toEqual([]);
});

test("accepts both flags on in the kore-local cluster", () => {
  expect(koreLocalSubstrateErrors(repository(koreLocal, substrateOn))).toEqual(
    [],
  );
});

test("refuses each flag on in a local cluster of another name, and names the cluster to use", () => {
  expect(koreLocalSubstrateErrors(repository(otherLocal, substrateOn))).toEqual(
    [
      refusalFor("agent-substrate", "kore-other"),
      refusalFor("agent-runtime-service", "kore-other"),
    ],
  );
});

test("names the cluster as unnamed when a local environment has no k3d cluster name", () => {
  expect(
    koreLocalSubstrateErrors(
      repository({ name: "local", provider: "k3d" }, substrateOn),
    ),
  ).toEqual([
    refusalFor("agent-substrate", "unnamed"),
    refusalFor("agent-runtime-service", "unnamed"),
  ]);
});

test("leaves the other environments to the flag manifest, which already refuses these flags there", () => {
  expect(
    koreLocalSubstrateErrors(
      repository({ name: "nonprod", provider: "managed" }, substrateOn),
    ),
  ).toEqual([]);
});
