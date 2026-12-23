import { beforeEach, expect, test, vi } from "vitest";
import { customCheck } from "./readiness-custom.js";
import {
  foreignCertificateResources,
  suborgListenerCertificates,
} from "./readiness-issuer.js";
import { namespacedCheck } from "./readiness-namespaced.js";
import { AVAILABLE, primeReadinessFakes, waitOn } from "./readiness-support.js";

vi.mock("./probe.js");
vi.mock("./readiness-custom.js");
vi.mock("./readiness-issuer.js");
vi.mock("./readiness-daemonset.js");
vi.mock("./readiness-webhook.js");
vi.mock("./readiness-poll.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./readiness-poll.js")>()),
  pollUntil: vi.fn(),
  failureAcrossBounds: vi.fn(),
  pause: vi.fn(),
  timeoutMilliseconds: vi.fn(),
  retryBudget: vi.fn(),
}));

beforeEach(primeReadinessFakes);
beforeEach(() => {
  vi.mocked(foreignCertificateResources).mockReturnValue([]);
  vi.mocked(suborgListenerCertificates).mockReturnValue([]);
  vi.mocked(customCheck).mockImplementation(namespacedCheck);
});

const ENTRY = "workers:deployment/pool";
const IN_WORKERS = ["--context", "k3d-kore-local", "--namespace", "workers"];

test("a Deployment in another namespace with an available replica is ready", async () => {
  const { run, wait } = waitOn([ENTRY], (args) =>
    args.includes(AVAILABLE) ? "available" : "",
  );

  await wait();

  expect(run.mock.calls.map((call) => call[1])).toEqual([
    [...IN_WORKERS, "get", "deployment/pool", "--output", "name"],
    [...IN_WORKERS, "rollout", "status", "deployment/pool", "--timeout=1s"],
    [...IN_WORKERS, "get", "deployment/pool", "--output", AVAILABLE],
  ]);
});

test("a Deployment in another namespace at 0 replicas is not ready, and the message names the brake", async () => {
  const { wait } = waitOn([ENTRY], () => "");

  await expect(wait()).rejects.toThrow(
    /^workers:deployment\/pool not ready .*deployment\/pool has no available replicas .*If it is at 0 replicas, its worker pool is at 0, and the brake may hold the pool there\. Run `kubectl --context k3d-kore-local --namespace workers get workerpools\.ate\.dev` to see the replicas\.$/,
  );
});
