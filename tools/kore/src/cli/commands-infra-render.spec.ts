import { expect, test, vi } from "vitest";
import { platformRender } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { flags, renderCases } from "./commands-infra-support.js";
import { print } from "./output.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";

// Moved from commands-infra.spec.ts, which is at its line limit (ADR 0098).
vi.mock("../platform/index.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();
const runner = sharedRunner;

test.each(renderCases)(
  "%s",
  async (_title, flagValues, directory, report, json) => {
    flags(flagValues);
    const context = fakeContext({
      command: "platform",
      action: "render",
      json,
    });
    expect(await platformCommand(context)).toBe(0);
    expect(platformRender).toHaveBeenCalledWith(repository, runner, directory, {
      offline: flagValues.offline === true,
    });
    expect(print).toHaveBeenCalledWith(report, json);
  },
);
