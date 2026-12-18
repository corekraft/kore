import { expect, test, vi } from "vitest";
import { platformRender } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { fakeContext, sharedRunner } from "./cli-support.js";
import { flags } from "./commands-infra-support.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

test("platform render --offline --chart-cache hands the cache directory to the render", async () => {
  flags({ offline: true, "chart-cache": "/cache" });
  await platformCommand(fakeContext({ command: "platform", action: "render" }));
  expect(platformRender).toHaveBeenCalledWith(
    expect.anything(),
    sharedRunner,
    undefined,
    { offline: true, chartCache: "/cache" },
  );
});
