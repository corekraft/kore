import { beforeEach, expect, test, vi } from "vitest";
import { openApplicationAdmission } from "./bootstrap.js";
import { enrollPlatformNamespaces } from "./enrollment.js";
import { writePlatformState } from "./platform-state.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { finishPlatformUp } from "./up-finish.js";

vi.mock("./bootstrap.js");
vi.mock("./enrollment.js");
vi.mock("./platform-state.js");

const local = fakeRepository({ provider: "k3d" });
let order: string[];

beforeEach(() => {
  order = [];
  vi.mocked(enrollPlatformNamespaces).mockImplementation(async () => {
    order.push("enroll");
  });
  vi.mocked(openApplicationAdmission).mockImplementation(async () => {
    order.push("open-gate");
    return {} as never;
  });
  vi.mocked(writePlatformState).mockImplementation(async (_repo, status) => {
    order.push(`state:${status}`);
  });
});

test("enrolls the platform namespaces, opens the admission gate, then records the platform as ready", async () => {
  await finishPlatformUp(local, fakeRunner().runner);
  expect(order).toEqual(["enroll", "open-gate", "state:ready"]);
});

test("a failing enrollment stops finish before the admission gate and the ready state", async () => {
  vi.mocked(enrollPlatformNamespaces).mockRejectedValueOnce(
    new Error("could not enroll the platform namespaces"),
  );
  await expect(finishPlatformUp(local, fakeRunner().runner)).rejects.toThrow(
    "could not enroll the platform namespaces",
  );
  expect(openApplicationAdmission).not.toHaveBeenCalled();
  expect(writePlatformState).not.toHaveBeenCalled();
});
