// The default share in the flow ladder command (#2189): the command prints the share's lines after the two-way door share's, and reports a read error with exit 1. The reads and the report are mocked (ADR 0098); the command's own wiring is what these specs test.
import { beforeEach, expect, it, vi } from "vitest";
import { ladderReport, twoWayDoorShare } from "../flow/index.js";
import { ladder } from "./flow-ladder-command.js";
import { contextWith } from "./command-support.js";
import { readLadder } from "./flow-ladder-facts.js";
import { readTwoWayDoors } from "./flow-ladder-two-way.js";
import {
  defaultShareLines,
  readDefaultShare,
} from "./flow-ladder-default-share.js";

vi.mock("../flow/index.js", () => ({
  ladderReport: vi.fn(),
  twoWayDoorShare: vi.fn(),
  STARTING_POSITION: new Date("2026-11-28T23:59:59.999Z"),
}));
vi.mock("./flow-ladder-facts.js", () => ({ readLadder: vi.fn() }));
vi.mock("./flow-ladder-two-way.js", () => ({
  readTwoWayDoors: vi.fn(),
  REVERTS_FROM: "2026-11-08",
}));
vi.mock("./flow-ladder-two-way-print.js", () => ({
  twoWayLines: () => ["TWO-WAY MARKER"],
}));
vi.mock("./flow-ladder-default-share.js", () => ({
  readDefaultShare: vi.fn(),
  defaultShareLines: vi.fn(),
}));

/** A ladder read and a report with nothing in them: the command's wiring, not its figures, is under test. */
const READ = {
  capabilities: [],
  items: [],
  reverts: [],
  reopens: [],
  closes: [],
  adrs: [],
  proofs: [],
  activations: [],
  problems: [],
  skipped: 0,
};
const REPORT = {
  capabilities: [],
  climbs: { overall: { climbs: 0, falls: 0 }, byProduct: {}, weeks: [] },
  problems: [],
  firstLive: {
    product: "ship-an-app",
    from: "2026-11-29T00:17:34.000Z",
    live: false,
    days: 0,
    capability: null,
    liveAt: null,
  },
};

beforeEach(() => {
  vi.mocked(readLadder).mockResolvedValue(READ as never);
  vi.mocked(readTwoWayDoors).mockResolvedValue({ changes: [], commits: [] });
  vi.mocked(readDefaultShare).mockResolvedValue({
    share: { weeks: [] } as never,
    supersedes: false,
  });
  vi.mocked(defaultShareLines).mockReturnValue([]);
  vi.mocked(ladderReport).mockReturnValue(REPORT as never);
  vi.mocked(twoWayDoorShare).mockReturnValue({} as never);
});

function contextOf() {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const context = contextWith(
    {
      clock: { now: () => new Date("2026-12-10T00:00:00.000Z") },
      fs: { writeFile: vi.fn() },
      stdout,
      stderr,
    },
    {},
    false,
  );
  return { context, stdout, stderr };
}

it("prints the default share's lines after the two-way door share's", async () => {
  vi.mocked(defaultShareLines).mockReturnValue(["DEFAULT SHARE LINE"]);
  const { context, stdout } = contextOf();

  await ladder.run(context);

  expect(defaultShareLines).toHaveBeenCalledWith({ weeks: [] }, false);
  const lines = String(stdout.mock.calls[0]?.[0]).split("\n");
  expect(lines).toContain("TWO-WAY MARKER");
  expect(lines).toContain("DEFAULT SHARE LINE");
  expect(lines.indexOf("DEFAULT SHARE LINE")).toBeGreaterThan(
    lines.indexOf("TWO-WAY MARKER"),
  );
});

it("reports a default share read error on stderr with exit 1, and prints nothing on stdout", async () => {
  vi.mocked(readDefaultShare).mockResolvedValue({
    error: "gh issue list failed: rate limited",
  });
  const { context, stdout, stderr } = contextOf();

  const code = await ladder.run(context);

  expect(code).toBe(1);
  expect(stdout).not.toHaveBeenCalled();
  expect(stderr).toHaveBeenCalledWith("gh issue list failed: rate limited\n");
});
