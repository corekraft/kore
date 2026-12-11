import { describe, expect, it, vi } from "vitest";
import { activationOf } from "./activation-run.js";
import { hintsOf } from "./precheck-pattern.js";

vi.mock("./activation-run.js", () => ({ activationOf: vi.fn() }));

const VIEW = {
  baseSha: "a".repeat(40),
  headSha: "b".repeat(40),
  body: "Safety pattern: activation",
  title: "a title",
  closes: undefined,
};

describe("hintsOf reads the activation check for the activation pattern", () => {
  it("reads the activation check with the owner's stop and returns it as the hint", async () => {
    const result = { flips: [], refusals: ["no outcome"] };
    vi.mocked(activationOf).mockResolvedValue(result);
    const context = { deps: {} } as never;
    const stop = vi.fn(async () => undefined);
    const api = vi.fn();

    const hints = await hintsOf(
      "activation",
      api,
      "corekraft/kore",
      { ...VIEW, activation: { context, stop } },
      [],
    );

    expect(hints).toEqual({ activation: result });
    expect(activationOf).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        repo: "corekraft/kore",
        baseSha: VIEW.baseSha,
        headSha: VIEW.headSha,
        body: VIEW.body,
        api,
        stop,
      }),
    );
  });

  it("reads no activation check for the activation pattern without an activation source", async () => {
    vi.mocked(activationOf).mockClear();

    const hints = await hintsOf(
      "activation",
      vi.fn(),
      "corekraft/kore",
      VIEW,
      [],
    );

    expect(activationOf).not.toHaveBeenCalled();
    expect(hints).toEqual({});
  });
});
