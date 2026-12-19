import { expect, test, vi } from "vitest";
import { fetchCharts } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("../platform/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();

test("platform fetch-charts writes the charts to the directory of --chart-cache and prints the files", async () => {
  flags({ "chart-cache": "/cache" });
  vi.mocked(fetchCharts).mockResolvedValue(["/cache/cert-manager-1.21.3.tgz"]);
  const context = fakeContext({ command: "platform", action: "fetch-charts" });
  expect(await platformCommand(context)).toBe(0);
  expect(fetchCharts).toHaveBeenCalledWith(repository, sharedRunner, "/cache");
  expect(print).toHaveBeenCalledWith(
    { fetched: ["/cache/cert-manager-1.21.3.tgz"] },
    false,
  );
});

test("platform fetch-charts refuses a run with no --chart-cache, and names the flag to pass", async () => {
  flags({});
  const context = fakeContext({ command: "platform", action: "fetch-charts" });
  await expect(platformCommand(context)).rejects.toThrow(
    "platform fetch-charts needs --chart-cache <directory>",
  );
  expect(fetchCharts).not.toHaveBeenCalled();
});

test("platform fetch-charts takes no environment mutation lock, since it touches no cluster", async () => {
  flags({ "chart-cache": "/cache" });
  vi.mocked(fetchCharts).mockResolvedValue([]);
  const context = fakeContext({ command: "platform", action: "fetch-charts" });
  await platformCommand(context);
  expect(context.mutate).not.toHaveBeenCalled();
});
