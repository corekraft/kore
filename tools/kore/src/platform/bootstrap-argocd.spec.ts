import { beforeEach, expect, test, vi } from "vitest";
import { assertExpectedCluster, clusterUp } from "../cluster/index.js";
import {
  enabledComponents,
  isLocalProvider,
  releaseOwner,
} from "../config/index.js";
import { ensureLocalSigningPublicKey } from "../images/index.js";
import { bootstrapControllers } from "./bootstrap.js";
import { bootstrapComponent } from "./bootstrap-component.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../cluster/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../cluster/index.js")>()),
  assertExpectedCluster: vi.fn(),
  clusterUp: vi.fn(),
}));
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./admission-gate.js");
vi.mock("./bootstrap-component.js");
vi.mock("./gated-release.js");
vi.mock("./readiness-gate.js");
vi.mock("./recovery-hold-refusal.js");

const local = fakeRepository({ provider: "k3d" });
const registry = fakeComponent({ name: "oci-registry", phase: "bootstrap" });
const prober = fakeComponent({
  name: "kore-canary-prober",
  phase: "observability",
});

beforeEach(() => {
  vi.mocked(assertExpectedCluster).mockResolvedValue(undefined);
  vi.mocked(clusterUp).mockResolvedValue(undefined);
  vi.mocked(bootstrapComponent).mockResolvedValue(undefined);
  vi.mocked(ensureLocalSigningPublicKey).mockResolvedValue(undefined);
  vi.mocked(isLocalProvider).mockImplementation(
    (environment) => environment.provider === "k3d",
  );
  vi.mocked(releaseOwner).mockReturnValue("kore");
});

test("with platform-argocd-delivery on, platform up installs no release that Argo CD owns, so the canary prober is left to its Application", async () => {
  vi.mocked(enabledComponents).mockReturnValue([registry, prober]);
  vi.mocked(releaseOwner).mockImplementation((_environment, component) =>
    component === prober ? "argocd" : "kore",
  );
  await bootstrapControllers(local, fakeRunner().runner);
  expect(bootstrapComponent).toHaveBeenCalledWith(
    local,
    expect.anything(),
    registry,
    false,
    expect.anything(),
  );
  expect(bootstrapComponent).not.toHaveBeenCalledWith(
    local,
    expect.anything(),
    prober,
    expect.anything(),
    expect.anything(),
  );
});

test("with platform-argocd-delivery off, platform up installs the canary prober itself, as before", async () => {
  vi.mocked(enabledComponents).mockReturnValue([prober]);
  await bootstrapControllers(local, fakeRunner().runner);
  expect(bootstrapComponent).toHaveBeenCalledWith(
    local,
    expect.anything(),
    prober,
    false,
    expect.anything(),
  );
});
