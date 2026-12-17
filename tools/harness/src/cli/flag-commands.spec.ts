import { describe, expect, it, vi } from "vitest";
import { flagCommands } from "./flag-commands.js";

vi.mock("./flag-activate-command.js", () => ({
  activate: { summary: "activate" },
}));
vi.mock("./flag-activate-owner-stop.js", () => ({
  underOwnerStop: (command: { summary: string }) => ({
    summary: `${command.summary} under the owner stop`,
  }),
}));
vi.mock("./flag-app-command.js", () => ({ flagApp: { summary: "app" } }));
vi.mock("./flag-audit-command.js", () => ({ audit: { summary: "audit" } }));
vi.mock("./flag-progress-command.js", () => ({
  progress: { summary: "progress" },
}));
vi.mock("./flag-retire-command.js", () => ({
  retire: { summary: "retire" },
}));

describe("flag command table", () => {
  it("names the activate, app, audit, progress and retire commands, each from its own module, with activate under the owner stop", () => {
    expect(flagCommands).toEqual({
      activate: { summary: "activate under the owner stop" },
      app: { summary: "app" },
      audit: { summary: "audit" },
      progress: { summary: "progress" },
      retire: { summary: "retire" },
    });
  });
});
