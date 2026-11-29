import { describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import { fakeClock } from "./deps-support.js";
import { displayName, modelOnScreen } from "./models.js";
import {
  MODEL_CHECKED_ROLES,
  modelRefusal,
  observeModel,
  unknownModelRefusal,
} from "./model-check.js";

vi.mock("./models.js");

async function pane(): Promise<{ terminals: FakeTerminals; id: string }> {
  const terminals = new FakeTerminals();
  const started = await terminals.run({ argv: ["claude"], cwd: "/w" });
  if ("error" in started) {
    throw new Error(started.error.message);
  }
  return { terminals, id: started.id };
}

/** Stubs the display names the harness knows: Sonnet and Haiku are named, any other model is not. */
function knowsSonnetAndHaiku(): void {
  vi.mocked(displayName).mockImplementation((model: string) => {
    if (model === "claude-sonnet-5-5") {
      return "Sonnet 5.5";
    }
    if (model === "claude-haiku-5-5") {
      return "Haiku 5.5";
    }
    return undefined;
  });
}

describe("MODEL_CHECKED_ROLES", () => {
  it("names the researcher and the challenger, the two roles whose model is verified", () => {
    expect(MODEL_CHECKED_ROLES).toStrictEqual(["researcher", "challenger"]);
  });
});

describe("observeModel polls the pane until its model shows", () => {
  it("verifies once the requested model's name is on the screen, after polling past the empty banner", async () => {
    knowsSonnetAndHaiku();
    vi.mocked(modelOnScreen)
      .mockReturnValueOnce({ status: "none" })
      .mockReturnValueOnce({ status: "verified" });
    const { terminals, id } = await pane();
    const clock = fakeClock();
    clock.sleep.mockImplementationOnce(() => {
      terminals.emit(id, "Sonnet 5.5 · Max");
      return Promise.resolve();
    });

    await expect(
      observeModel({ clock }, terminals, id, "claude-sonnet-5-5"),
    ).resolves.toStrictEqual({ status: "verified" });
    expect(modelOnScreen).toHaveBeenNthCalledWith(1, "claude-sonnet-5-5", "");
    expect(modelOnScreen).toHaveBeenNthCalledWith(
      2,
      "claude-sonnet-5-5",
      "Sonnet 5.5 · Max",
    );
    expect(clock.sleep).toHaveBeenCalledExactlyOnceWith(2_000);
  });

  it("reports a mismatch naming the model the screen shows, and stops polling at once", async () => {
    knowsSonnetAndHaiku();
    vi.mocked(modelOnScreen).mockReturnValueOnce({
      status: "mismatch",
      seen: "Haiku 5.5",
    });
    const { terminals, id } = await pane();
    terminals.emit(id, "Haiku 5.5 · Max");
    const clock = fakeClock();

    await expect(
      observeModel({ clock }, terminals, id, "claude-sonnet-5-5"),
    ).resolves.toStrictEqual({ status: "mismatch", seen: "Haiku 5.5" });
    expect(clock.sleep).not.toHaveBeenCalled();
  });

  it("reports the model unobservable, with the reason, when no model name shows within 60 seconds", async () => {
    knowsSonnetAndHaiku();
    vi.mocked(modelOnScreen).mockReturnValue({ status: "none" });
    const { terminals, id } = await pane();
    const clock = fakeClock();

    await expect(
      observeModel({ clock }, terminals, id, "claude-sonnet-5-5"),
    ).resolves.toStrictEqual({
      status: "unobservable",
      reason: "its screen showed no model name within 60 s",
    });
    expect(clock.sleep.mock.calls.length).toBe(30);
  });
});

describe("observeModel gives up on a pane it cannot read or a model it cannot name", () => {
  it("reports the model unobservable, naming the read failure, when hc cannot read the pane", async () => {
    knowsSonnetAndHaiku();
    const { terminals } = await pane();
    const clock = fakeClock();

    await expect(
      observeModel({ clock }, terminals, "t-missing", "claude-sonnet-5-5"),
    ).resolves.toStrictEqual({
      status: "unobservable",
      reason: expect.stringContaining("no terminal t-missing"),
    });
    expect(clock.sleep).not.toHaveBeenCalled();
    expect(modelOnScreen).not.toHaveBeenCalled();
  });

  it("reports a model with no display name unobservable before reading the pane", async () => {
    knowsSonnetAndHaiku();
    const { terminals, id } = await pane();
    const clock = fakeClock();

    await expect(
      observeModel({ clock }, terminals, id, "claude-future-9"),
    ).resolves.toStrictEqual({
      status: "unobservable",
      reason: "claude-future-9 has no display name the harness knows",
    });
    expect(modelOnScreen).not.toHaveBeenCalled();
    expect(clock.sleep).not.toHaveBeenCalled();
  });
});

describe("modelRefusal and unknownModelRefusal say what drifted and how to relaunch", () => {
  it("names both models, says the brief was not sent, and gives the --model relaunch", () => {
    knowsSonnetAndHaiku();

    expect(
      modelRefusal("image-trust-reader", "challenger", "claude-sonnet-5-5", {
        status: "mismatch",
        seen: "Haiku 5.5",
      }),
    ).toBe(
      "image-trust-reader runs Haiku 5.5, but Sonnet 5.5 (claude-sonnet-5-5) was requested. Its brief was not sent. Relaunch it with --model claude-sonnet-5-5: rerun session spawn --role challenger --name image-trust-reader --model claude-sonnet-5-5 with the same brief.",
    );
    expect(displayName).toHaveBeenCalledWith("claude-sonnet-5-5");
  });

  it("names why an unobservable model could not be verified, and gives the same relaunch", () => {
    knowsSonnetAndHaiku();

    expect(
      modelRefusal("image-trust-reader", "researcher", "claude-haiku-5-5", {
        status: "unobservable",
        reason: "its screen showed no model name within 60 s",
      }),
    ).toBe(
      "image-trust-reader's model could not be verified: its screen showed no model name within 60 s. Its brief was not sent. Relaunch it with --model claude-haiku-5-5: rerun session spawn --role researcher --name image-trust-reader --model claude-haiku-5-5 with the same brief.",
    );
  });

  it("falls back to the model ID when the harness has no display name for it", () => {
    vi.mocked(displayName).mockReturnValue(undefined);

    expect(
      modelRefusal("image-trust-reader", "challenger", "claude-future-9", {
        status: "mismatch",
        seen: "Haiku 5.5",
      }),
    ).toBe(
      "image-trust-reader runs Haiku 5.5, but claude-future-9 (claude-future-9) was requested. Its brief was not sent. Relaunch it with --model claude-future-9: rerun session spawn --role challenger --name image-trust-reader --model claude-future-9 with the same brief.",
    );
  });

  it("refuses a model the harness has no display name for, before any pane starts", () => {
    vi.mocked(displayName).mockReturnValue(undefined);

    expect(unknownModelRefusal("image-trust-reader", "claude-future-9")).toBe(
      "claude-future-9 has no display name the harness knows, so image-trust-reader's model cannot be verified. Nothing was started. Pass a model the harness names, such as claude-haiku-5-5 or claude-sonnet-5-5.",
    );
  });
});
