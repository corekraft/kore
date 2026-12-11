import { beforeEach, describe, expect, it, vi } from "vitest";
import { measuringRule, type Overlay } from "../flag/index.js";
import { localFlagOn } from "./pr-open-review.js";
import { MEASURES_LOCAL_FLAG, measuringOn } from "./flag-activate-measures.js";
import { fakeContext } from "./command-support.js";

vi.mock("./pr-open-review.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  measuringRule: vi.fn(),
}));

const FLAG = "review-delta";
const LOCAL: Overlay = {
  environment: "local",
  path: "infra/environments/local/environment.yaml",
  text: "",
  features: { [FLAG]: false },
  production: false,
};
const measures =
  vi.fn<
    (
      flag: string,
      overlay: { environment: string; production?: boolean },
    ) => boolean
  >();

beforeEach(() => {
  vi.mocked(localFlagOn).mockResolvedValue(true);
  measures.mockReturnValue(true);
  vi.mocked(measuringRule).mockResolvedValue(measures);
});

describe("measuringOn", () => {
  it("measures a flag the rule measures while the gate flag is on in local", async () => {
    const { context } = fakeContext({ options: { environment: "local" } });
    expect(await measuringOn(context, "/repo", FLAG, LOCAL)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(context, MEASURES_LOCAL_FLAG);
    expect(measures).toHaveBeenCalledWith(FLAG, LOCAL);
  });

  it("refuses to measure while the gate flag is off, and never asks the rule", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context } = fakeContext({ options: { environment: "local" } });
    expect(await measuringOn(context, "/repo", FLAG, LOCAL)).toBe(false);
    expect(measuringRule).not.toHaveBeenCalled();
  });

  it("does not measure a flag the rule declines, even with the gate on", async () => {
    measures.mockReturnValue(false);
    const { context } = fakeContext({ options: { environment: "local" } });
    expect(await measuringOn(context, "/repo", FLAG, LOCAL)).toBe(false);
  });
});
