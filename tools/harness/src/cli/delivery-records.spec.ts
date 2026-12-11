import { describe, expect, it, vi } from "vitest";
import { deliveryRecords } from "./delivery-records.js";

const {
  rulesetCommands,
  statusCommand,
  judgeCommands,
  reviewCommands,
  prCommands,
} = vi.hoisted(() => ({
  rulesetCommands: { ruleset: {} },
  statusCommand: {},
  judgeCommands: { judge: {} },
  reviewCommands: { review: {} },
  prCommands: { pr: {} },
}));

vi.mock("../ruleset/index.js", () => ({ rulesetCommands }));
vi.mock("./status-command.js", () => ({ statusCommand }));
vi.mock("./judge-commands.js", () => ({
  judgeCommands,
  reviewCommands,
  prCommands,
}));

describe("delivery records command map", () => {
  it("groups the delivery loop's records under exactly these domain words", () => {
    expect(Object.keys(deliveryRecords).sort()).toEqual([
      "judge",
      "pr",
      "review",
      "ruleset",
      "status",
    ]);
  });

  it("maps ruleset, judge, review and pr to their own command maps", () => {
    expect(deliveryRecords.ruleset).toBe(rulesetCommands);
    expect(deliveryRecords.judge).toMatchObject(judgeCommands);
    expect(deliveryRecords.judge).toHaveProperty("expand-proof");
    expect(deliveryRecords.review).toBe(reviewCommands);
    expect(deliveryRecords.pr).toBe(prCommands);
  });

  it("gives status the empty command word, since it is the domain's only command", () => {
    expect(deliveryRecords.status).toEqual({ "": statusCommand });
  });
});
