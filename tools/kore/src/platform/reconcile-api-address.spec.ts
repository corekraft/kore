import { beforeEach, expect, test, vi } from "vitest";
import { withFailFast } from "./fail-fast.js";
import { desiredFingerprint } from "./fingerprint.js";
import { envOption, helmUpgradeArgs, withAbsoluteChart } from "./helm.js";
import { helmReleaseStatus, rolloutLabelArgs } from "./probe.js";
import { reconcileComponent, reconcileIfNeeded } from "./reconcile.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("./fail-fast.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fail-fast.js")>()),
  withFailFast: vi.fn(),
}));
vi.mock("./helm.js");
vi.mock("./probe.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./probe.js")>()),
  externalDnsSecretVersion: vi.fn(),
  helmReleaseStatus: vi.fn(),
  rolloutLabelArgs: vi.fn(),
  substrateSetupVersion: vi.fn(),
}));
vi.mock("./readiness.js");
vi.mock("./release-recovery.js");

const on = fakeRepository({ features: { "agent-substrate": true } });
const off = fakeRepository({ features: { "agent-substrate": false } });
const releases = ["kore-agent-runtime", "kore-agent-substrate"];
const two = ["192.0.2.10", "198.51.100.7"];

beforeEach(() => {
  vi.mocked(rolloutLabelArgs).mockResolvedValue([]);
  vi.mocked(helmReleaseStatus).mockResolvedValue("deployed");
  vi.mocked(withFailFast).mockImplementation((_repo, runner, _c, run) =>
    run(runner),
  );
  vi.mocked(helmUpgradeArgs).mockImplementation((_repo, c) => [
    "upgrade",
    c.name,
  ]);
  vi.mocked(envOption).mockReturnValue({});
  vi.mocked(withAbsoluteChart).mockImplementation((_repo, _c, args) => args);
});

function cluster(addresses: string[], ports = [6443], deployed = "") {
  return fakeRunner((command, args) => {
    if (command === "kubectl") {
      return JSON.stringify({
        endpoints: addresses.map((address) => ({ addresses: [address] })),
        ports: ports.map((port) => ({ port, protocol: "TCP" })),
      });
    }
    return args[0] === "history"
      ? JSON.stringify([{ status: "deployed", description: deployed }])
      : "";
  });
}

async function upgradeArgs(repository: typeof on, name: string) {
  const { runner, run } = cluster(two);
  await reconcileComponent(repository, runner, fakeComponent({ name }));
  return run.mock.calls.find(([command]) => command === "helm")![1];
}

async function platformUp(name: string, addresses: string[], port = 6443) {
  const installed = await upgradeArgs(on, name);
  const deployed = installed[installed.indexOf("--description") + 1]!;
  const { runner, run } = cluster(addresses, [port], deployed);
  await reconcileIfNeeded(on, runner, fakeComponent({ name }));
  return run.mock.calls
    .filter(([command]) => command === "helm")
    .map(([, args]) => args[0]);
}

test.each(releases)(
  "%s is not upgraded while the Kubernetes API keeps its addresses and port, in any order",
  async (name) => {
    expect(await platformUp(name, [...two].reverse())).toEqual(["history"]);
  },
);

test.each(releases)(
  "%s is upgraded when the Kubernetes API has a new address",
  async (name) => {
    expect(await platformUp(name, ["203.0.113.5"])).toEqual([
      "history",
      "upgrade",
    ]);
  },
);

test.each(releases)(
  "%s is upgraded when the Kubernetes API has a new port",
  async (name) => {
    expect(await platformUp(name, two, 443)).toEqual(["history", "upgrade"]);
  },
);

test.each(releases)("%s gives helm no address", async (name) => {
  expect((await upgradeArgs(on, name)).join(" ")).not.toMatch(
    /192\.0\.2\.10|198\.51\.100\.7/,
  );
});

test.each(releases)(
  "%s stops before the install when the cluster gives no address",
  async (name) => {
    const { runner, run } = cluster([]);

    await expect(
      reconcileComponent(on, runner, fakeComponent({ name })),
    ).rejects.toThrow("gives no address or no port of the Kubernetes API");
    expect(run.mock.calls.filter(([command]) => command === "helm")).toEqual(
      [],
    );
  },
);

test.each<[string, typeof on, string]>([
  ["a release that looks up no address", on, "reference"],
  ["kore-agent-runtime with its flag off", off, "kore-agent-runtime"],
  ["kore-agent-substrate with its flag off", off, "kore-agent-substrate"],
])("%s keeps the fingerprint that it had", async (_what, repository, name) => {
  const args = await upgradeArgs(repository, name);

  expect(args[args.indexOf("--description") + 1]).toBe(
    desiredFingerprint(repository, fakeComponent({ name })),
  );
});
