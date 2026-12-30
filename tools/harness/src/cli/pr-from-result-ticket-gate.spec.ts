import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import {
  TICKET_TAKE_FLAG,
  ticketTakeGate,
  ticketTakeOn,
  ticketTakeRefusal,
} from "./pr-from-result-ticket-gate.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const ROOT = "/repo";
const TICKET = 9793;
const REPO = "corekraft/kore";
const fs = {} as FileSystem;
const runner = { run: vi.fn<Runner["run"]>() };
const deps = {
  fs,
  runner,
  root: vi.fn(async () => ROOT),
} as unknown as Parameters<typeof ticketTakeGate>[0];

const overlayWith = (features: Record<string, boolean>): Overlay => ({
  environment: "local",
  path: "local",
  text: "",
  features,
});

const FILES_LINE = "- `docs/operations/registry.md`";
const VALID_BODY = [
  "## Problem",
  "",
  "A ticket.",
  "",
  "## Files",
  "",
  FILES_LINE,
  "",
  "Safety pattern: feature-flagged",
].join("\n");

function answerGh(body: string, repo = REPO): void {
  runner.run.mockImplementation((command, args) => {
    if (command !== "gh") {
      return Promise.resolve({ code: 0, stdout: "", stderr: "" });
    }
    if (args[0] === "repo" && args[1] === "view") {
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify({ nameWithOwner: repo }),
        stderr: "",
      });
    }
    if (args[0] === "issue" && args[1] === "view") {
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          title: "Refuse a ticket early",
          url: `https://github.com/${repo}/issues/${TICKET}`,
          body,
        }),
        stderr: "",
      });
    }
    return Promise.resolve({ code: 1, stdout: "", stderr: "unexpected call" });
  });
}

const withFilesLine = (line: string): string =>
  VALID_BODY.replace(FILES_LINE, line);
const withPattern = (pattern: string): string =>
  VALID_BODY.replace(
    "Safety pattern: feature-flagged",
    `Safety pattern: ${pattern}`,
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue(
    overlayWith({ [TICKET_TAKE_FLAG]: true }),
  );
  answerGh(VALID_BODY);
});

describe("the ticket gate flag", () => {
  it("is named pr-from-result-ticket-gate", () => {
    expect(TICKET_TAKE_FLAG).toBe("pr-from-result-ticket-gate");
  });

  it("is off when the local overlay sets it to false", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ [TICKET_TAKE_FLAG]: false }),
    );

    expect(await ticketTakeOn(fs, ROOT)).toBe(false);
  });

  it("is on only when the local overlay sets it to true", async () => {
    expect(await ticketTakeOn(fs, ROOT)).toBe(true);
  });

  it("is off when no environment has an overlay", async () => {
    vi.mocked(environments).mockResolvedValue([]);

    expect(await ticketTakeOn(fs, ROOT)).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});

describe("the gate skips work it does not gate", () => {
  it("skips the gate with no GitHub read while the flag is off", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));

    await expect(ticketTakeGate(deps, "writer", `#${TICKET}`)).resolves.toBe(
      undefined,
    );
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("skips the gate for a role that is not a writer, and reads nothing", async () => {
    await expect(ticketTakeGate(deps, "reader", `#${TICKET}`)).resolves.toBe(
      undefined,
    );
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("skips the gate for a writer with no ticket number, and reads nothing", async () => {
    await expect(ticketTakeGate(deps, "writer", undefined)).resolves.toBe(
      undefined,
    );
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe("the gate passes a ticket pr from-result can take", () => {
  it("passes a valid ticket through the same readers, reading GitHub twice", async () => {
    await expect(ticketTakeGate(deps, "writer", `#${TICKET}`)).resolves.toBe(
      undefined,
    );
    expect(runner.run).toHaveBeenCalledTimes(2);
    expect(ticketTakeRefusal(TICKET, VALID_BODY)).toBeUndefined();
  });
});

describe("the gate refuses the Files lines pr from-result refuses", () => {
  it("refuses backticks with a note after the path, naming the ticket and line", () => {
    const line = "- `docs/operations/registry.md` (new)";

    expect(ticketTakeRefusal(TICKET, withFilesLine(line))).toBe(
      "Ticket #9793 cannot be taken by `harness pr from-result`: " +
        "The section Files of the ticket names ``docs/operations/registry.md` (new)`, which a fixed rule refuses, so nothing was unpacked; remove that entry from the section Files on GitHub, then rerun. " +
        `Line 7: ${line}.`,
    );
  });

  it("refuses a folder under the decisions folder of a domain, naming the line", () => {
    const line = "- docs/domains/platform-releases/decisions/";

    expect(ticketTakeRefusal(TICKET, withFilesLine(line))).toBe(
      "Ticket #9793 cannot be taken by `harness pr from-result`: " +
        "The section Files of the ticket names `docs/domains/platform-releases/decisions/`, which a fixed rule refuses, so nothing was unpacked; remove that entry from the section Files on GitHub, then rerun. " +
        `Line 7: ${line}.`,
    );
  });

  it("refuses a path whose name holds a refused word, naming the line", () => {
    const line = "- docs/operations/signing-and-keys.md";

    expect(ticketTakeRefusal(TICKET, withFilesLine(line))).toBe(
      "Ticket #9793 cannot be taken by `harness pr from-result`: " +
        "The section Files of the ticket names `docs/operations/signing-and-keys.md`, which a fixed rule refuses, so nothing was unpacked; remove that entry from the section Files on GitHub, then rerun. " +
        `Line 7: ${line}.`,
    );
  });
});

describe("the gate refuses a section Files that names no path", () => {
  const refusal =
    "Ticket #9793 cannot be taken by `harness pr from-result`: " +
    "The section Files of the ticket names no path, so nothing was unpacked; name each changed file in the section Files on GitHub, then rerun.";

  it("refuses a ticket with no section Files and a good Safety pattern", () => {
    const body = VALID_BODY.replace(`## Files\n\n${FILES_LINE}\n\n`, "");

    expect(ticketTakeRefusal(TICKET, body)).toBe(refusal);
  });

  it("refuses a section Files with no dash path and a good Safety pattern", () => {
    const body = withFilesLine("The author names the files later.");

    expect(ticketTakeRefusal(TICKET, body)).toBe(refusal);
  });
});

describe("the gate refuses Safety pattern lines pr from-result refuses", () => {
  it("refuses a ticket with no Safety pattern line, naming the missing line", () => {
    const body = VALID_BODY.replace("\nSafety pattern: feature-flagged", "");

    expect(ticketTakeRefusal(TICKET, body)).toBe(
      "Ticket #9793 cannot be taken by `harness pr from-result`: the ticket has no `Safety pattern:` line. Add the line to the ticket on GitHub, then rerun.",
    );
  });

  it("refuses an unknown safety pattern, naming the ticket and the line", () => {
    expect(ticketTakeRefusal(TICKET, withPattern("made-up"))).toBe(
      "Ticket #9793 cannot be taken by `harness pr from-result`: " +
        'the ticket\'s Safety pattern line names "made-up", which is not a safety pattern. ' +
        "Fix that line to one of no-behaviour-change, feature-flagged, dark-launched, branch-by-abstraction, expand-contract, or none, then fix the line in the ticket on GitHub and rerun. " +
        "Line 9: Safety pattern: made-up.",
    );
  });

  it.each(["none", "expand-contract"])(
    "refuses Safety pattern %s, which pr from-result handles by hand, naming the line",
    (pattern) => {
      expect(ticketTakeRefusal(TICKET, withPattern(pattern))).toBe(
        `Ticket #9793 cannot be taken by \`harness pr from-result\`: ` +
          `The ticket's Safety pattern is ${pattern}, so harness pr from-result refuses it before anything is unpacked, committed or pushed; open that pull request by hand with \`harness pr open\`. ` +
          `Line 9: Safety pattern: ${pattern}.`,
      );
    },
  );
});

describe("the gate refuses a ticket whose facts cannot be read", () => {
  it("refuses to pass when gh repo view fails, and names the ticket", async () => {
    runner.run.mockResolvedValueOnce({
      code: 1,
      stdout: "",
      stderr: "not logged in",
    });

    const refusal = await ticketTakeGate(deps, "writer", `#${TICKET}`);

    expect(refusal).toContain(`Ticket #${TICKET} cannot be checked`);
    expect(refusal).toContain("not logged in");
    expect(refusal).toContain("gh auth status");
  });

  it("refuses to pass when gh issue view fails, and names the ticket", async () => {
    runner.run.mockImplementation((command, args) => {
      if (command === "gh" && args[0] === "repo") {
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({ nameWithOwner: REPO }),
          stderr: "",
        });
      }
      return Promise.resolve({
        code: 1,
        stdout: "",
        stderr: "issue not found",
      });
    });

    const refusal = await ticketTakeGate(deps, "writer", `#${TICKET}`);

    expect(refusal).toContain(`Ticket #${TICKET} cannot be checked`);
    expect(refusal).toContain("gh issue view failed");
  });
});
