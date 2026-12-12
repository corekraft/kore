import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { gatewayDeclaresClusterIP } from "./gateway-service-type.js";
import { waitForGateway } from "./readiness-gateway.js";
import {
  BASE,
  GATEWAY,
  accepted,
  gateway,
  kube,
  primeGatewayFakes,
  programmed,
  repository,
} from "./readiness-gateway-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("./gateway-proof.js");
vi.mock("./readiness-poll.js");
vi.mock("./gateway-service-type.js");

beforeEach(() => {
  primeGatewayFakes();
  vi.mocked(gatewayDeclaresClusterIP).mockReset();
});

const resolvedRefs = [
  {
    name: "https",
    conditions: [{ type: "ResolvedRefs", status: "True" }],
  },
];

const clusterIPService = { items: [{ spec: { type: "ClusterIP" } }] };

function clusterIPFlag(on: boolean): void {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => on && flag === "gateway-cluster-ip",
  );
}

test("a ClusterIP Service passes when the flag is on and the values set gateway.service.type to ClusterIP", async () => {
  clusterIPFlag(true);
  vi.mocked(gatewayDeclaresClusterIP).mockResolvedValue(true);
  const { runner } = kube({
    "gateway/kore": gateway([accepted, programmed], resolvedRefs),
    "--selector": clusterIPService,
  });

  await expect(
    waitForGateway(repository, runner, BASE, GATEWAY, "10m"),
  ).resolves.toBeUndefined();
});

test("a ClusterIP Service is refused with the old message when the flag is off, even if the values set ClusterIP", async () => {
  clusterIPFlag(false);
  vi.mocked(gatewayDeclaresClusterIP).mockResolvedValue(true);
  const { runner } = kube({
    "gateway/kore": gateway([accepted, programmed]),
    "--selector": clusterIPService,
  });

  await expect(
    waitForGateway(repository, runner, BASE, GATEWAY, "10m"),
  ).rejects.toThrow(
    "Service has no LoadBalancer address or node port; Programmed is True",
  );
  expect(gatewayDeclaresClusterIP).not.toHaveBeenCalled();
});

test("a ClusterIP Service is refused with the same message when the flag is on but the values do not set ClusterIP", async () => {
  clusterIPFlag(true);
  vi.mocked(gatewayDeclaresClusterIP).mockResolvedValue(false);
  const { runner } = kube({
    "gateway/kore": gateway([accepted, programmed]),
    "--selector": clusterIPService,
  });

  await expect(
    waitForGateway(repository, runner, BASE, GATEWAY, "10m"),
  ).rejects.toThrow(
    "Service has no LoadBalancer address or node port; Programmed is True",
  );
});

test("a ClusterIP Service next to a NodePort Service on another node port is still refused when the flag is on and the values set ClusterIP", async () => {
  clusterIPFlag(true);
  vi.mocked(gatewayDeclaresClusterIP).mockResolvedValue(true);
  const { runner } = kube({
    "gateway/kore": gateway([accepted, programmed]),
    "--selector": {
      items: [
        { spec: { type: "ClusterIP" } },
        { spec: { type: "NodePort", ports: [{ nodePort: 31000 }] } },
      ],
    },
  });

  await expect(
    waitForGateway(repository, runner, BASE, GATEWAY, "10m"),
  ).rejects.toThrow(
    "Service has node port 31000 but the configured node port 30443 is not assigned",
  );
});

test("a Service with a LoadBalancer address or a node port never reads the values", async () => {
  clusterIPFlag(true);
  const { runner } = kube({
    "gateway/kore": gateway([accepted, programmed], resolvedRefs),
    "--selector": {
      items: [{ spec: { type: "NodePort", ports: [{ nodePort: 30443 }] } }],
    },
  });

  await waitForGateway(repository, runner, BASE, GATEWAY, "10m");

  expect(gatewayDeclaresClusterIP).not.toHaveBeenCalled();
});
