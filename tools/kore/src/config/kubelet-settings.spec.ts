// Docs: docs/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md
import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { kubeletSettingErrors } from "./kubelet-settings.js";
import { nodeCapacityErrors } from "./node-capacity.js";
import type { Environment } from "./types.js";

const cluster: NonNullable<Environment["cluster"]> = {
  profile: "external",
  kubernetesVersion: "1.37.2",
  driver: "external",
  containerRuntime: "containerd",
  cpus: 4,
  memoryMB: 20480,
  diskSize: "300g",
};

function withKubelet(
  kubelet: NonNullable<NonNullable<Environment["cluster"]>["kubelet"]>,
): Environment {
  return fakeEnvironment({
    name: "vps",
    provider: "managed",
    cluster: { ...cluster, kubelet },
  });
}

test("an overlay that declares no kubelet settings reports nothing, so every existing overlay still validates", () => {
  expect(
    kubeletSettingErrors(fakeEnvironment({ provider: "managed", cluster })),
  ).toEqual([]);
});

test.each([
  ["nodefsAvailable", "10%", "2Gi"],
  ["nodefsInodesFree", "5%", undefined],
  ["imagefsAvailable", "15%", "20Gi"],
  ["imagefsInodesFree", "5%", undefined],
])(
  "evictionHard.%s accepts a percent or, where kubelet allows it, a memory quantity",
  (signal, percent, quantity) => {
    expect(
      kubeletSettingErrors(
        withKubelet({ evictionHard: { [signal]: percent } }),
      ),
    ).toEqual([]);
    if (quantity !== undefined) {
      expect(
        kubeletSettingErrors(
          withKubelet({ evictionHard: { [signal]: quantity } }),
        ),
      ).toEqual([]);
    }
  },
);

test.each([
  ["nodefsAvailable", "10"],
  ["nodefsInodesFree", "2Gi"],
  ["imagefsAvailable", "fifteen percent"],
  ["imagefsInodesFree", "101%"],
])(
  "evictionHard.%s refuses %s, naming the field and what it takes",
  (signal, bad) => {
    const errors = kubeletSettingErrors(
      withKubelet({ evictionHard: { [signal]: bad } }),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(
      `environment.cluster.kubelet.evictionHard.${signal}`,
    );
    expect(errors[0]).toContain("a percent such as");
  },
);

test("the memory eviction floor must sit above the kubelet default of 100Mi, which it replaces", () => {
  const above = nodeCapacityErrors(
    withKubelet({ evictionHard: { memory: "101Mi" } }),
  );
  expect(above).toEqual([]);
  for (const atOrBelow of ["100Mi", "102400Ki", "64Mi"]) {
    const errors = nodeCapacityErrors(
      withKubelet({ evictionHard: { memory: atOrBelow } }),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(
      "environment.cluster.kubelet.evictionHard.memory",
    );
    expect(errors[0]).toContain("above the kubelet default of 100Mi");
  }
});

test("imageGCHighThresholdPercent and imageGCLowThresholdPercent take whole percents from 0 to 100", () => {
  expect(
    kubeletSettingErrors(
      withKubelet({
        imageGCHighThresholdPercent: 85,
        imageGCLowThresholdPercent: 80,
      }),
    ),
  ).toEqual([]);
  for (const bad of [101, -1, 85.5]) {
    const errors = kubeletSettingErrors(
      withKubelet({
        imageGCHighThresholdPercent: bad,
        imageGCLowThresholdPercent: 80,
      }),
    );
    expect(errors.join("\n")).toContain(
      "environment.cluster.kubelet.imageGCHighThresholdPercent must be a whole percent from 0 to 100",
    );
  }
});

test("the image garbage-collection low threshold may not exceed the high one, because kubelet refuses it", () => {
  const errors = kubeletSettingErrors(
    withKubelet({
      imageGCHighThresholdPercent: 70,
      imageGCLowThresholdPercent: 80,
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain(
    "imageGCLowThresholdPercent must not exceed imageGCHighThresholdPercent",
  );
});

test("shutdownGracePeriod and shutdownGracePeriodCriticalPods take a duration in seconds, minutes or hours", () => {
  expect(
    kubeletSettingErrors(
      withKubelet({
        shutdownGracePeriod: "10m",
        shutdownGracePeriodCriticalPods: "30s",
      }),
    ),
  ).toEqual([]);
  for (const field of [
    "shutdownGracePeriod",
    "shutdownGracePeriodCriticalPods",
  ]) {
    const errors = kubeletSettingErrors(withKubelet({ [field]: "600" }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(
      `environment.cluster.kubelet.${field} must be a duration such as`,
    );
  }
});

test("the critical-pod shutdown period may not exceed the whole shutdown period, because kubelet refuses it", () => {
  const errors = kubeletSettingErrors(
    withKubelet({
      shutdownGracePeriod: "30s",
      shutdownGracePeriodCriticalPods: "1m",
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain(
    "shutdownGracePeriodCriticalPods must not exceed shutdownGracePeriod",
  );
});
