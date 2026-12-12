import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { reasonOf } from "./preflight-message.js";
import { onHostClusterProblems } from "./preflight-on-host-cluster.js";

vi.mock("./preflight-message.js");

const repository: Repository = fakeRepository({
  name: "vps",
  provider: "managed",
  kubeContext: "kore-vps",
});

beforeEach(() => {
  vi.mocked(reasonOf).mockReturnValue("REASON");
});

test("a context whose server is the loopback address over https is on the host, with no problem", async () => {
  const { runner } = fakeRunner(() => "https://127.0.0.1:6443");
  expect(await onHostClusterProblems(repository, runner)).toEqual([]);
});

test("the server is read from the environment's context, with one minified kubectl config view", async () => {
  const { runner, run } = fakeRunner(() => "https://127.0.0.1:6443");
  await onHostClusterProblems(repository, runner);
  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      "config",
      "view",
      "--context",
      "kore-vps",
      "--minify",
      "-o",
      "jsonpath={.clusters[0].cluster.server}",
    ],
    { capture: true },
  );
});

test("a context whose kubectl command fails is named as an on-host cluster problem, with the reason and the fix", async () => {
  const runner: Runner = {
    run: vi.fn(async () => {
      throw new Error("error: context kore-vps does not exist");
    }),
  };
  const [problem] = await onHostClusterProblems(repository, runner);
  expect(problem?.name).toBe("on-host cluster");
  expect(problem?.problem).toContain("kubectl --context kore-vps");
  expect(problem?.problem).toContain("REASON");
  expect(problem?.fix).toBe(
    "use a kubeconfig with the context `kore-vps` and the server `https://127.0.0.1:6443`",
  );
});

test.each([
  ["an address on the tailnet", "https://100.64.0.7:6443"],
  ["plain http on the loopback address", "http://127.0.0.1:6443"],
  [
    "a host name that begins with the loopback address",
    "https://127.0.0.1.example.com:6443",
  ],
])(
  "a context whose server is %s is refused, with the fix that names the loopback server",
  async (_, server) => {
    const { runner } = fakeRunner(() => server);
    const [problem] = await onHostClusterProblems(repository, runner);
    expect(problem?.name).toBe("on-host cluster");
    expect(problem?.problem).toContain("kore-vps");
    expect(problem?.problem).not.toContain(server);
    expect(problem?.fix).toBe(
      "use a kubeconfig with the context `kore-vps` and the server `https://127.0.0.1:6443`",
    );
  },
);
