import { describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  rehearse: { name: "rehearse" },
  slots: { name: "slots" },
}));

// Factory mocks: each command is a unit of its own, so this spec only checks the table that names them.
vi.mock("./proof-rehearse-command.js", () => ({
  proofRehearseCommand: fakes.rehearse,
}));
vi.mock("./proof-slots-command.js", () => ({
  proofSlotsCommand: fakes.slots,
}));

import { proofCommands } from "./proof-commands.js";

describe("the proof domain's command table", () => {
  it("names rehearse and slots, each routed to its own command", () => {
    expect(proofCommands).toEqual({
      rehearse: fakes.rehearse,
      slots: fakes.slots,
    });
  });
});
