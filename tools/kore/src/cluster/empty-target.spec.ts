import { beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./cluster-support.js";
import { assertExpectedCluster } from "./cluster.js";
import { ClusterUnavailableError } from "./cluster-unavailable.js";
import { assertManagedCluster } from "./empty-target.js";

vi.mock("./cluster.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cluster.js")>()),
  assertExpectedCluster: vi.fn(),
}));

const flagOn = { "managed-empty-target-check": true };
const nonprod = (features: Record<string, boolean> = {}) =>
  fakeRepository({
    name: "nonprod",
    provider: "managed",
    kubeContext: "kore-nonprod",
    features,
  });

beforeEach(() => {
  vi.mocked(assertExpectedCluster).mockReset();
  vi.mocked(assertExpectedCluster).mockResolvedValue(undefined);
});

test("with the check on, a managed target that answers passes without a refusal", async () => {
  await expect(
    assertManagedCluster(nonprod(flagOn), fakeRunner().runner),
  ).resolves.toBeUndefined();
});

test("with the check on, a managed target that does not answer is refused, and the refusal names the Ansible step and the target", async () => {
  vi.mocked(assertExpectedCluster).mockRejectedValueOnce(
    new ClusterUnavailableError("the context kore-nonprod is not reachable"),
  );
  const refusal = assertManagedCluster(nonprod(flagOn), fakeRunner().runner);
  await expect(refusal).rejects.toThrow("ansible-playbook --diff epyc.yaml");
  await expect(refusal).rejects.toThrow("kore-nonprod");
  await expect(refusal).rejects.toThrow("kore could not read kore-nonprod");
});

test("with the check on, the refusal keeps the read failure as its cause", async () => {
  const cause = new Error("the context kore-nonprod is not reachable");
  vi.mocked(assertExpectedCluster).mockRejectedValueOnce(cause);
  const error = await assertManagedCluster(
    nonprod(flagOn),
    fakeRunner().runner,
  ).catch((caught: unknown) => caught);
  expect((error as Error).cause).toBe(cause);
});

test("with the check off, a managed target that does not answer keeps its own error, with no refusal", async () => {
  const unavailable = new ClusterUnavailableError("managed");
  vi.mocked(assertExpectedCluster).mockRejectedValueOnce(unavailable);
  const error = await assertManagedCluster(
    nonprod({ "managed-empty-target-check": false }),
    fakeRunner().runner,
  ).catch((caught: unknown) => caught);
  expect(error).toBe(unavailable);
});

test("with the check off, a managed target is read exactly as before", async () => {
  const { runner } = fakeRunner();
  await assertManagedCluster(nonprod(), runner);
  expect(assertExpectedCluster).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: expect.objectContaining({ kubeContext: "kore-nonprod" }),
    }),
    runner,
  );
});
