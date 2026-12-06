import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { reasonOf } from "./preflight-message.js";
import { hostAddressProblems } from "./preflight-host-addresses.js";

vi.mock("./preflight-message.js");

beforeEach(() => {
  vi.mocked(reasonOf).mockReturnValue("REASON");
});

const vps = (features: Record<string, boolean> | undefined) =>
  fakeRepository({
    name: "vps",
    provider: "managed",
    kubeContext: "kore-vps",
    features,
  });

const configMapPresent = "configmap/kore-host-addresses\n";

test("with external-gateway off, the host-address ConfigMap is not read and no prerequisite is missing", async () => {
  const { runner, run } = fakeRunner();
  expect(
    await hostAddressProblems(vps({ "external-gateway": false }), runner),
  ).toEqual([]);
  expect(run).not.toHaveBeenCalled();
});

test("with external-gateway not declared in the environment, the ConfigMap is not read", async () => {
  const { runner, run } = fakeRunner();
  expect(await hostAddressProblems(vps(undefined), runner)).toEqual([]);
  expect(run).not.toHaveBeenCalled();
});

test("with external-gateway on and the host-address ConfigMap present, no prerequisite is missing", async () => {
  const { runner } = fakeRunner(() => configMapPresent);
  expect(
    await hostAddressProblems(vps({ "external-gateway": true }), runner),
  ).toEqual([]);
});

test("with external-gateway on and the host-address ConfigMap absent, the refusal names the ConfigMap and the host command that publishes it", async () => {
  const { runner } = fakeRunner(() => "");
  const problems = await hostAddressProblems(
    vps({ "external-gateway": true }),
    runner,
  );
  expect(problems).toHaveLength(1);
  const [problem] = problems;
  expect(problem?.name).toBe("host addresses");
  expect(problem?.problem).toContain("kore-host-addresses");
  expect(problem?.problem).toContain("kore-system");
  expect(problem?.fix).toContain("mise run vps-apply");
  expect(problem?.fix).toContain("host-published-ports");
});

test("the read is a get of that one ConfigMap by name in kore-system, in the environment's context, printing only its name", async () => {
  const { runner, run } = fakeRunner(() => configMapPresent);
  await hostAddressProblems(vps({ "external-gateway": true }), runner);
  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      "--context",
      "kore-vps",
      "--namespace",
      "kore-system",
      "get",
      "configmap",
      "kore-host-addresses",
      "--ignore-not-found",
      "--request-timeout=10s",
      "-o",
      "name",
    ],
    { capture: true },
  );
});

test("a read that does not succeed is named as a prerequisite with the reason the message helper gives for it", async () => {
  const error = new Error("dial tcp 100.101.102.103:6443: connection refused");
  const runner: Runner = {
    run: async () => {
      throw error;
    },
  };
  const problems = await hostAddressProblems(
    vps({ "external-gateway": true }),
    runner,
  );
  expect(reasonOf).toHaveBeenCalledWith(error);
  expect(problems).toHaveLength(1);
  const [problem] = problems;
  expect(problem?.problem).toContain("did not succeed");
  expect(problem?.problem).toContain("kore-host-addresses");
  expect(problem?.problem).toContain("REASON");
});
