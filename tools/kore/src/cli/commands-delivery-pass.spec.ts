import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  decideDeliveryPass,
  readDeliveryPassFacts,
} from "../app-release/index.js";
import { deliveryPassCommand } from "./commands-delivery.js";
import { fakeContext, fakeRepository, parsedArgs } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("node:fs/promises");
vi.mock("../app-release/index.js");
vi.mock("./output.js");

const decision = {
  app: "reference",
  bumpChecklist: {
    state: "skipped",
    reason: "flag off",
    flag: "app-delivery-bump-checklist",
  },
} as unknown as Awaited<ReturnType<typeof decideDeliveryPass>>;

const facts = {
  input: { app: "reference" },
  ports: {},
} as unknown as ReturnType<typeof readDeliveryPassFacts>;

describe("delivery-pass decides one app from a facts file and prints the decision", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(readFile).mockResolvedValue("FACTS" as never);
    vi.mocked(readDeliveryPassFacts).mockReturnValue(facts);
    vi.mocked(decideDeliveryPass).mockResolvedValue(decision);
  });

  test("decides with the environment that --environment named, and prints the decision as JSON", async () => {
    const context = fakeContext({
      repository: fakeRepository({ name: "nonprod", features: {} }),
      parsed: parsedArgs({ input: "facts.json", environment: "nonprod" }),
    });
    expect(await deliveryPassCommand(context)).toBe(0);
    expect(readFile).toHaveBeenCalledWith("facts.json", "utf8");
    expect(readDeliveryPassFacts).toHaveBeenCalledWith("FACTS");
    expect(decideDeliveryPass).toHaveBeenCalledWith(
      expect.objectContaining({ name: "nonprod" }),
      facts.input,
      facts.ports,
    );
    expect(print).toHaveBeenCalledWith(decision, true);
  });

  test("runs no command through the runner, whatever the flags say", async () => {
    const run = vi.fn();
    await deliveryPassCommand(
      fakeContext({
        runner: { run } as never,
        parsed: parsedArgs({ input: "facts.json" }),
      }),
    );
    expect(run).not.toHaveBeenCalled();
  });

  test("refuses a run with no --input, naming the whole command", async () => {
    await expect(
      deliveryPassCommand(fakeContext({ parsed: parsedArgs({}) })),
    ).rejects.toThrow(
      "delivery-pass needs the facts file: kore delivery-pass --input <file.json>",
    );
    expect(decideDeliveryPass).not.toHaveBeenCalled();
  });

  test("refuses a facts file it cannot read, naming its path", async () => {
    vi.mocked(readFile).mockRejectedValue(new Error("ENOENT: no such file"));
    await expect(
      deliveryPassCommand(
        fakeContext({ parsed: parsedArgs({ input: "missing.json" }) }),
      ),
    ).rejects.toThrow(
      "delivery-pass cannot read the facts file missing.json: ENOENT: no such file",
    );
    expect(decideDeliveryPass).not.toHaveBeenCalled();
  });
});
