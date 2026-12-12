import { beforeEach, expect, test, vi } from "vitest";
import { bootstrapControllers } from "./bootstrap.js";
import { platformUp } from "./up.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../security/index.js");
vi.mock("./bootstrap.js");
vi.mock("./handover.js");
vi.mock("./enrollment.js");
vi.mock("./gated-release.js");
vi.mock("./platform-state.js");

const local = fakeRepository({ provider: "k3d" });

beforeEach(() => {
  vi.mocked(bootstrapControllers).mockResolvedValue(local);
});

test("platform up gives the remove-alert-delivery option to bootstrap", async () => {
  const { runner } = fakeRunner();
  await platformUp(local, runner, { removeAlertDelivery: true });
  expect(bootstrapControllers).toHaveBeenCalledWith(
    local,
    runner,
    expect.objectContaining({ removeAlertDelivery: true }),
  );
});

test("platform up without the remove-alert-delivery option does not tell bootstrap to skip the live alert email", async () => {
  const { runner } = fakeRunner();
  await platformUp(local, runner);
  expect(
    vi.mocked(bootstrapControllers).mock.calls[0]?.[2]?.removeAlertDelivery,
  ).not.toBe(true);
});
