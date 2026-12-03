import { beforeEach, expect, test, vi } from "vitest";
import { withFailFast } from "./fail-fast.js";
import { helmReleaseArgs } from "./fingerprint.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
import { reconcileComponent } from "./reconcile.js";
import { upgradeRecovering } from "./upgrade-recovery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("./fail-fast.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fail-fast.js")>()),
  withFailFast: vi.fn(),
}));
vi.mock("./fingerprint.js");
vi.mock("./helm.js");
vi.mock("./probe.js");
vi.mock("./readiness.js");
vi.mock("./upgrade-recovery.js");

const repository = fakeRepository();
const chart = fakeComponent();

beforeEach(() => {
  vi.mocked(withFailFast).mockImplementation((_repo, runner, _c, run) =>
    run(runner),
  );
  vi.mocked(helmReleaseArgs).mockImplementation((_repo, c) => [
    "upgrade",
    c.name,
  ]);
  vi.mocked(helmEnv).mockReturnValue(undefined);
  vi.mocked(envOption).mockReturnValue({});
  vi.mocked(withAbsoluteChart).mockImplementation((_repo, _c, args) => args);
});

test.each([true, false])(
  "an upgrade is recovered knowing whether kore-config-delivery is installed (%s), so the Argo CD refusal applies only once it is",
  async (deliveryInstalled) => {
    const { runner } = fakeRunner();
    await reconcileComponent(repository, runner, chart, {}, deliveryInstalled);
    expect(upgradeRecovering).toHaveBeenCalledWith(
      repository,
      runner,
      chart,
      expect.any(Function),
      deliveryInstalled,
    );
  },
);

test("an upgrade reconciled without the delivery argument is recovered as not installed, so helm still rolls back", async () => {
  const { runner } = fakeRunner();
  await reconcileComponent(repository, runner, chart);
  expect(upgradeRecovering).toHaveBeenCalledWith(
    repository,
    runner,
    chart,
    expect.any(Function),
    false,
  );
});
