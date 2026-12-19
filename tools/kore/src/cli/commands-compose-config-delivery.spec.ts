import { beforeEach, expect, test, vi } from "vitest";
import {
  composeConfigDeliveryFeatures,
  writeComposedFile,
} from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { composeConfigDeliveryCommand } from "./commands-compose-config-delivery.js";
import { flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { print } from "./output.js";
import { usage } from "./usage.js";

vi.mock("../platform/index.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const commit = "9f3c2ab";
const outputDirectory = "/out";
const nonprod = fakeRepository({
  name: "nonprod",
  features: { "config-delivery-composer": true },
});
const nonprodOff = fakeRepository({
  name: "nonprod",
  features: { "config-delivery-composer": false },
});

beforeEach(() => {
  vi.clearAllMocks();
});

test("refuses to compose while config-delivery-composer is off, names the flag, and writes no file", async () => {
  flags({ commit, output: outputDirectory });
  vi.mocked(composeConfigDeliveryFeatures).mockResolvedValue(undefined);
  const context = fakeContext({
    command: "platform",
    action: "compose-config-delivery",
    repository: nonprodOff,
  });
  await expect(composeConfigDeliveryCommand(context)).rejects.toThrow(
    "`config-delivery-composer` is off in nonprod, so no file was composed or written. Run `harness flag progress` to see the flags, then rerun once the flag is on for nonprod.",
  );
  expect(composeConfigDeliveryFeatures).not.toHaveBeenCalled();
  expect(writeComposedFile).not.toHaveBeenCalled();
});

test("refuses a commit that git cannot find, and writes no file", async () => {
  flags({ commit: "abc1234", output: outputDirectory });
  vi.mocked(composeConfigDeliveryFeatures).mockRejectedValue(
    new Error(
      "cannot read infra/environments/nonprod/environment.yaml at commit abc1234",
    ),
  );
  const context = fakeContext({
    command: "platform",
    action: "compose-config-delivery",
    repository: nonprod,
  });
  await expect(composeConfigDeliveryCommand(context)).rejects.toThrow(
    "cannot read infra/environments/nonprod/environment.yaml at commit abc1234",
  );
  expect(writeComposedFile).not.toHaveBeenCalled();
});

test("composes the commit's features with the mocked runner, writes the file under --output, and prints its path", async () => {
  flags({ commit, output: outputDirectory });
  const file = {
    relativePath: "kore-config-delivery/features.json",
    text: '{\n  "features": {}\n}\n',
  };
  vi.mocked(composeConfigDeliveryFeatures).mockResolvedValue(file);
  vi.mocked(writeComposedFile).mockResolvedValue(
    "/out/kore-config-delivery/features.json",
  );
  const context = fakeContext({
    command: "platform",
    action: "compose-config-delivery",
    repository: nonprod,
  });
  expect(await composeConfigDeliveryCommand(context)).toBe(0);
  expect(composeConfigDeliveryFeatures).toHaveBeenCalledWith(
    { root: "/repo", environment: nonprod.environment, commit },
    sharedRunner,
  );
  expect(writeComposedFile).toHaveBeenCalledWith(outputDirectory, file);
  expect(print).toHaveBeenCalledWith(
    { written: "/out/kore-config-delivery/features.json" },
    false,
  );
});

test("refuses a run with no --commit, and names the flag to pass", async () => {
  flags({ output: outputDirectory });
  const context = fakeContext({
    command: "platform",
    action: "compose-config-delivery",
    repository: nonprod,
  });
  await expect(composeConfigDeliveryCommand(context)).rejects.toThrow(
    "platform compose-config-delivery needs --commit <sha>",
  );
  expect(composeConfigDeliveryFeatures).not.toHaveBeenCalled();
});

test("refuses a run with no --output, and names the flag to pass", async () => {
  flags({ commit });
  const context = fakeContext({
    command: "platform",
    action: "compose-config-delivery",
    repository: nonprod,
  });
  await expect(composeConfigDeliveryCommand(context)).rejects.toThrow(
    "platform compose-config-delivery needs --output <directory>",
  );
  expect(composeConfigDeliveryFeatures).not.toHaveBeenCalled();
});

test("the platform command dispatches compose-config-delivery to the handler, which writes the file", async () => {
  flags({ commit, output: outputDirectory });
  const file = {
    relativePath: "kore-config-delivery/features.json",
    text: '{\n  "features": {}\n}\n',
  };
  vi.mocked(composeConfigDeliveryFeatures).mockResolvedValue(file);
  vi.mocked(writeComposedFile).mockResolvedValue(
    "/out/kore-config-delivery/features.json",
  );
  const context = fakeContext({
    command: "platform",
    action: "compose-config-delivery",
    repository: nonprod,
  });
  expect(await platformCommand(context)).toBe(0);
  expect(writeComposedFile).toHaveBeenCalledWith(outputDirectory, file);
});

test("usage lists kore platform compose-config-delivery with its environment, commit and output", () => {
  const line = usage
    .split("\n")
    .find((candidate) =>
      candidate.includes("kore platform compose-config-delivery"),
    );
  expect(line).toBeDefined();
  expect(line).toContain(
    "kore platform compose-config-delivery --environment <name> --commit <sha> --output <directory>",
  );
  expect(line).toContain("config-delivery-composer");
});
