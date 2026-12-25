import { expect, test, vi } from "vitest";
import type { ApprovedEntry } from "./approved.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { managedMirrorErrors } from "./mirror.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
}));

const MIRROR = "ghcr.io/corekraft/kore/mirror";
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

function managed() {
  return fakeRepository({
    root: "/repo",
    environment: fakeEnvironment({
      platformMirror: MIRROR,
      componentValues: {},
      componentSources: {},
    }),
  });
}

const images = ["agent-runtime-service", "agent-runtime-agent-sandbox"].map(
  approved,
);

const noRewrite = (name: string) =>
  `${name}: no managed rewrite to ${MIRROR}/${name}; add it to the environment's mirror overlay or record why it is exempt`;

test("both agent-runtime images are exempt while their flags are off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(await managedMirrorErrors(managed(), images)).toEqual([]);
});

test("an agent-runtime service and sandbox image is not exempt when agent substrate is on", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "agent-substrate",
  );
  expect(await managedMirrorErrors(managed(), images)).toEqual([
    noRewrite("agent-runtime-service"),
    noRewrite("agent-runtime-agent-sandbox"),
  ]);
});

test("an agent-runtime service image is not exempt when its own flag is on, and the sandbox stays exempt", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "agent-runtime-service",
  );
  expect(await managedMirrorErrors(managed(), images)).toEqual([
    noRewrite("agent-runtime-service"),
  ]);
});
