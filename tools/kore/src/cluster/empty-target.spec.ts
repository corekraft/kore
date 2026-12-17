import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { fakeRepository, fakeRunner } from "./cluster-support.js";
import { assertExpectedCluster } from "./cluster.js";
import { ClusterUnavailableError } from "./cluster-unavailable.js";
import { assertManagedCluster } from "./empty-target.js";

vi.mock("../config/index.js");
vi.mock("./cluster.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cluster.js")>()),
  assertExpectedCluster: vi.fn(),
}));

const nonprod = () =>
  fakeRepository({
    name: "nonprod",
    provider: "managed",
    kubeContext: "kore-nonprod",
  });

beforeEach(() => {
  vi.mocked(assertExpectedCluster).mockReset();
  vi.mocked(assertExpectedCluster).mockResolvedValue(undefined);
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("with the check on, a managed target that answers passes without a refusal", async () => {
  await expect(
    assertManagedCluster(nonprod(), fakeRunner().runner),
  ).resolves.toBeUndefined();
});

test("with the check on, a managed target that does not answer is refused, and the refusal names the Ansible step and the target", async () => {
  vi.mocked(assertExpectedCluster).mockRejectedValueOnce(
    new ClusterUnavailableError("the context kore-nonprod is not reachable"),
  );
  const refusal = assertManagedCluster(nonprod(), fakeRunner().runner);
  await expect(refusal).rejects.toThrow("ansible-playbook --diff epyc.yaml");
  await expect(refusal).rejects.toThrow("kore-nonprod");
  await expect(refusal).rejects.toThrow("kore could not read kore-nonprod");
});

test("with the check on, the refusal keeps the read failure as its cause", async () => {
  const cause = new Error("the context kore-nonprod is not reachable");
  vi.mocked(assertExpectedCluster).mockRejectedValueOnce(cause);
  const refusal = assertManagedCluster(nonprod(), fakeRunner().runner);
  await expect(refusal).rejects.toMatchObject({ cause });
});

test("with the check off, a managed target that does not answer keeps its own error, with no refusal", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const unavailable = new ClusterUnavailableError("managed");
  vi.mocked(assertExpectedCluster).mockRejectedValueOnce(unavailable);
  await expect(
    assertManagedCluster(nonprod(), fakeRunner().runner),
  ).rejects.toBe(unavailable);
});

test("with the check off, a managed target is read exactly as before", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { runner } = fakeRunner();
  await assertManagedCluster(nonprod(), runner);
  expect(assertExpectedCluster).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: expect.objectContaining({ kubeContext: "kore-nonprod" }),
    }),
    runner,
  );
});
