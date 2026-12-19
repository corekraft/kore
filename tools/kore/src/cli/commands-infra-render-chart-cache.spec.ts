import { expect, test, vi } from "vitest";
import { platformRender } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { fakeContext, parsedArgs, sharedRunner } from "./cli-support.js";
import { flags } from "./commands-infra-support.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const needsDirectory =
  "platform render --chart-cache needs a directory. To fix: rerun with --chart-cache /path/to/cache";

function render(chartCache: string | boolean) {
  return platformCommand(
    fakeContext({
      command: "platform",
      action: "render",
      parsed: parsedArgs({ offline: true, "chart-cache": chartCache }),
    }),
  );
}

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

test("platform render refuses a bare --chart-cache before any helm call", async () => {
  await expect(render(true)).rejects.toThrow(needsDirectory);
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render refuses an empty --chart-cache before any helm call", async () => {
  flags({ offline: true, "chart-cache": "" });
  await expect(render("")).rejects.toThrow(needsDirectory);
  expect(platformRender).not.toHaveBeenCalled();
});
