import { expect, test, vi } from "vitest";
import {
  assertRunningK3dMatchesOverlay,
  ClusterUnavailableError,
  clusterUp,
} from "../cluster/index.js";
import { bootstrapControllers } from "./bootstrap.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../cluster/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../cluster/index.js")>()),
  assertRunningK3dMatchesOverlay: vi.fn(),
  clusterUp: vi.fn(),
}));

const kubeLocal = fakeRepository({
  features: { "agent-substrate": true },
  k3d: { clusterName: "kore-local", serviceCidr: "10.96.0.0/12", ports: [] },
});

test("with agent-substrate on in kore-local, a running cluster that publishes a port on 0.0.0.0 stops the start before it reads anything else", async () => {
  const { runner, run } = fakeRunner((_command, args) =>
    args[0] === "ps"
      ? "k3d-kore-local-serverlb"
      : JSON.stringify({
          "30443/tcp": [{ HostIp: "0.0.0.0", HostPort: "443" }],
        }),
  );

  await expect(bootstrapControllers(kubeLocal, runner)).rejects.toThrow(
    "publishes ports on an address that is not loopback",
  );

  expect(run.mock.calls.map(([command]) => command)).toEqual([
    "docker",
    "docker",
  ]);
});

test("a stopped kore-local that publishes a port on 0.0.0.0 once clusterUp starts it is refused before the start goes on", async () => {
  let started = false;
  vi.mocked(assertRunningK3dMatchesOverlay).mockRejectedValueOnce(
    new ClusterUnavailableError("k3d-kore-local"),
  );
  vi.mocked(clusterUp).mockImplementation(async () => {
    started = true;
  });
  const running = () => (started ? "k3d-kore-local-serverlb" : "");
  const { runner } = fakeRunner((_command, args) =>
    args[0] === "ps"
      ? running()
      : JSON.stringify({
          "30443/tcp": [{ HostIp: "0.0.0.0", HostPort: "443" }],
        }),
  );

  await expect(bootstrapControllers(kubeLocal, runner)).rejects.toThrow(
    "publishes ports on an address that is not loopback",
  );

  expect(clusterUp).toHaveBeenCalledOnce();
});
