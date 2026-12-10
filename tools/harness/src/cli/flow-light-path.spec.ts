import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { lightPathOn } from "./flow-light-path.js";
import { localFlagOn } from "./pr-open-review.js";

vi.mock("./pr-open-review.js");

const context = (stderr = vi.fn()) =>
  ({ deps: { stderr } }) as unknown as CommandContext;

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
});

describe("lightPathOn: reads the light-path flag for the sessions split", () => {
  it("reads the light-path flag from the local overlay, and gives its value", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    const ctx = context();

    expect(await lightPathOn(ctx)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(ctx, "light-path");
  });

  it("says the flag was not read, names the overlay to fix, and reads it as off", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(
      new FlagError("the local overlay sets light-path to a word"),
    );
    const stderr = vi.fn();

    expect(await lightPathOn(context(stderr))).toBe(false);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "light-path was not read, so no sessions per merged change are printed",
      ),
    );
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "Fix the value in infra/environments/local/environment.yaml.",
      ),
    );
  });

  it("passes any other error up, so a broken read is not hidden", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new Error("disk gone"));

    await expect(lightPathOn(context())).rejects.toThrow("disk gone");
  });
});
