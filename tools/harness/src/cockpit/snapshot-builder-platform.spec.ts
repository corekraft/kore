import { describe, expect, it } from "vitest";
import type { PlatformService } from "./platform-services.js";
import { buildSnapshot, type SnapshotInput } from "./snapshot-builder.js";

const OBSERVED = "2026-12-16T09:00:00Z";
const FLAG = "autoscaling-defaults";

function servicesOf(platformServices: PlatformService[]) {
  const input: SnapshotInput = {
    observedAt: OBSERVED,
    plans: [],
    platformServices,
  };
  return buildSnapshot(input).services;
}

function offFeatureOf(name: string, services: ReturnType<typeof servicesOf>) {
  return services.find((service) => service.name === name)?.features[0];
}

describe("buildSnapshot names the subject of each off feature by its component and its flag", () => {
  it("gives two components that share one flag name two subjects", () => {
    const services = servicesOf([
      { name: "metrics-server", label: "metrics-server", offFlag: FLAG },
      {
        name: "cluster-autoscaler",
        label: "cluster-autoscaler",
        offFlag: FLAG,
      },
    ]);

    expect(offFeatureOf("metrics-server", services)?.subjectKey).toBe(
      `metrics-server:flag:${FLAG}`,
    );
    expect(offFeatureOf("cluster-autoscaler", services)?.subjectKey).toBe(
      `cluster-autoscaler:flag:${FLAG}`,
    );
  });
});

describe("buildSnapshot lists the cards with a display name first, each group in its input order", () => {
  it("puts each card with a display name before each card with a plain name, and keeps each group's input order", () => {
    const services = servicesOf([
      { name: "oci-registry", label: "oci-registry", offFlag: undefined },
      {
        name: "metrics-server",
        label: "Metrics · metrics-server",
        offFlag: undefined,
      },
      { name: "argocd", label: "argocd", offFlag: undefined },
      {
        name: "agentgateway",
        label: "Gateway · agentgateway",
        offFlag: undefined,
      },
    ]);

    expect(services.map((service) => service.name)).toEqual([
      "Metrics · metrics-server",
      "Gateway · agentgateway",
      "oci-registry",
      "argocd",
    ]);
  });
});

describe("buildSnapshot keys the platform cell and the uptime by kore-nonprod", () => {
  it("names the environment of an off cell and of the uptime as kore-nonprod", () => {
    const [service] = servicesOf([
      { name: "metrics-server", label: "metrics-server", offFlag: FLAG },
    ]);

    expect(Object.keys(service?.features[0]?.cells ?? {})).toEqual([
      "kore-nonprod",
    ]);
    expect(Object.keys(service?.uptime ?? {})).toEqual(["kore-nonprod"]);
  });
});
