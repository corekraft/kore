import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import type { ApprovedEntry } from "./approved.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { managedMirrorErrors } from "./mirror.js";

vi.mock("node:fs/promises", () => ({
  readFile: vi.fn(),
  readdir: vi.fn(),
}));
vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
}));
vi.mock("./manifest-images.js");

const MIRROR = "ghcr.io/corekraft/kore/mirror";
const LAYER = "infra/environments/nonprod/values/mirror/agent-substrate.yaml";
const A = `sha256:${"a".repeat(64)}`;

function approved(name: string): ApprovedEntry {
  return {
    name,
    image: `docker.io/example/${name}:1.0@${A}`,
    evidence: {
      method: "registry-digest",
      source: "test",
      checked: "2026-12-25",
      provenance: { signed: false },
    },
    seed: false,
  };
}

function managed(withLayer: boolean) {
  return fakeRepository({
    root: "/repo",
    environment: fakeEnvironment({
      platformMirror: MIRROR,
      componentValues: withLayer ? { "kore-agent-substrate": [LAYER] } : {},
      componentSources: {},
    }),
  });
}

function layerHolds(value: unknown) {
  vi.mocked(readFile).mockImplementation(async () => JSON.stringify(value));
}

function flagsOn(...flags: string[]) {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    flags.includes(flag),
  );
}

const images = ["agent-runtime-service", "agent-runtime-agent-sandbox"].map(
  approved,
);

const noRewrite = (name: string) =>
  `${name}: no managed rewrite to ${MIRROR}/${name}; add it to the environment's mirror overlay or record why it is exempt`;

test("both agent-runtime images are exempt while their flags are off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(await managedMirrorErrors(managed(false), images)).toEqual([]);
});

test("with agent substrate on and no image value, the agent-runtime images stay exempt", async () => {
  flagsOn("agent-substrate");
  layerHolds({ caller: { namespace: "agent-runtime" } });
  expect(await managedMirrorErrors(managed(true), images)).toEqual([]);
});

test("a value that names the upstream repository of an agent-runtime image refuses it with no managed rewrite", async () => {
  flagsOn("agent-substrate");
  layerHolds({
    setup: { image: `docker.io/example/agent-runtime-service:1.0@${A}` },
  });
  expect(await managedMirrorErrors(managed(true), images)).toEqual([
    noRewrite("agent-runtime-service"),
  ]);
});

test("a value that names the mirror repository of an agent-runtime image is its rewrite", async () => {
  flagsOn("agent-substrate");
  layerHolds({ setup: { image: `${MIRROR}/agent-runtime-service@${A}` } });
  expect(await managedMirrorErrors(managed(true), images)).toEqual([]);
});

test("the service image is not exempt while its own flag is on, with no mirror value, and the sandbox stays exempt", async () => {
  flagsOn("agent-runtime-service");
  expect(await managedMirrorErrors(managed(false), images)).toEqual([
    noRewrite("agent-runtime-service"),
  ]);
});
