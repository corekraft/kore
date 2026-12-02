import { vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { routeProblem } from "./gateway-proof.js";
import { pollUntil } from "./readiness-poll.js";

export const BASE = [
  "--context",
  "k3d-kore-local",
  "--namespace",
  "kore-system",
];
export const GATEWAY = "gateway/kore";

export const repository = {
  environment: {
    kubeContext: "k3d-kore-local",
    gateway: { port: 8443 },
    k3d: {
      ports: [
        { hostAddress: "127.0.0.1", hostPort: 443, loadBalancerPort: 30443 },
      ],
    },
  },
} as unknown as Repository;

type Reply = Record<string, unknown>;

export function kube(replies: Reply) {
  const run = vi.fn<Runner["run"]>(async (_command, args) => {
    const joined = args.join(" ");
    const key = Object.keys(replies).find((candidate) =>
      joined.includes(candidate),
    );
    const answer = key === undefined ? {} : replies[key];
    return {
      stdout: typeof answer === "string" ? answer : JSON.stringify(answer),
      stderr: "",
      code: 0,
    };
  });
  return { runner: { run } as Runner, run };
}

export const gateway = (conditions: object[], listeners: object[] = []) => ({
  status: { conditions, listeners },
});
export const accepted = { type: "Accepted", status: "True" };
export const programmed = { type: "Programmed", status: "True" };
export const published = {
  items: [
    {
      spec: { type: "LoadBalancer" },
      status: { loadBalancer: { ingress: [{ ip: "10.0.0.2" }] } },
    },
  ],
};
export const passing = {
  "gateway/kore": gateway(
    [accepted, programmed],
    [{ name: "https", conditions: [{ type: "ResolvedRefs", status: "True" }] }],
  ),
  "--selector": published,
};

export function primeGatewayFakes(): void {
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(routeProblem).mockReturnValue(undefined);
  vi.mocked(pollUntil).mockImplementation(async (_timeout, probe) => {
    const reason = await probe();
    if (reason !== undefined) {
      throw new Error(reason);
    }
  });
}
