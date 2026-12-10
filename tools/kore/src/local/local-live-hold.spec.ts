import { expect, test, vi } from "vitest";
import { isLocalProvider } from "../config/index.js";
import { platformUp, refuseWhileHoldLive } from "../platform/index.js";
import { localUp } from "./local.js";
import { fakeRepository, fakeRunner } from "./local-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("../platform/index.js");

test("local up refuses before the platform comes up while a live hold is set", async () => {
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(refuseWhileHoldLive).mockRejectedValue(new Error("live hold"));
  await expect(localUp(fakeRepository(), fakeRunner().runner)).rejects.toThrow(
    "live hold",
  );
  expect(platformUp).not.toHaveBeenCalled();
});
