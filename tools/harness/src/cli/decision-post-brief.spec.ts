import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionBriefDedupeOn,
  decisionResearchFirstOn,
  decisionSupersedesOn,
  DecisionError,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import {
  briefOptionsOf,
  supersedesOf,
  supersessionPorts,
} from "./decision-post-brief.js";
import { forgetSupersessions } from "./decision-supersessions.js";

vi.mock("./decision-supersessions.js", () => ({
  forgetSupersessions: vi.fn(),
}));

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  decisionBriefDedupeOn: vi.fn(() => Promise.resolve(false)),
  BRIEF_LABEL: "shape:decision",
  decisionResearchFirstOn: vi.fn(),
  decisionSupersedesOn: vi.fn(),
}));

const ROOT = "/repo";

const untouched = (): never => {
  throw new Error("the brief's flag reads no file: its overlay is mocked");
};
const FS: FileSystem = {
  readFile: untouched,
  readLines: untouched,
  writeFile: untouched,
  createFile: untouched,
  appendFile: untouched,
  exists: untouched,
  readdir: untouched,
  remove: untouched,
  readlink: untouched,
  mtimeMs: untouched,
  isDirectory: untouched,
  readHead: untouched,
  readFrom: untouched,
  hasGlobMatch: untouched,
};

function portsWith(
  stdout: string,
  code = 0,
  refusal?: { ok: false; field: string; message: string },
) {
  const run = vi.fn(() => Promise.resolve({ code, stdout, stderr: "boom" }));
  const { ledger, write } =
    refusal === undefined ? fakeLedger() : fakeLedger([], refusal);
  const command = contextWith({
    runner: { run },
    clock: { now: () => new Date("2026-11-30T10:00:00Z") },
  });
  return {
    run,
    ledgerRecord: write,
    ports: supersessionPorts(command, ROOT, ledger),
  };
}

const SUPERSEDES_OFF =
  "--supersedes names the decision this brief replaces, but the decision-supersedes flag is off in the local overlay, so nothing is filed. Drop --supersedes, or have decision-supersedes activated with harness flag activate, then rerun the same command.";

describe("briefOptionsOf: --supersedes is refused while decision-supersedes is off (#2777)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(decisionResearchFirstOn).mockResolvedValue(false);
  });

  it("refuses --supersedes with a DecisionError that names the flag and the fix, while the flag is off", async () => {
    vi.mocked(decisionSupersedesOn).mockResolvedValue(false);

    const error = await briefOptionsOf(FS, ROOT, { supersedes: 2189 }).catch(
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(DecisionError);
    expect(error).toMatchObject({ message: SUPERSEDES_OFF });
  });

  it("hands the supersedes through, with researchFirst, while decision-supersedes is on", async () => {
    vi.mocked(decisionSupersedesOn).mockResolvedValue(true);

    expect(await briefOptionsOf(FS, ROOT, { supersedes: 2189 })).toEqual({
      supersedes: 2189,
      researchFirst: false,
    });
    expect(decisionSupersedesOn).toHaveBeenCalledWith(FS, ROOT);
  });

  it("reads no supersedes flag for a brief that names no --supersedes, so the brief files as on main", async () => {
    vi.mocked(decisionSupersedesOn).mockResolvedValue(false);

    expect(await briefOptionsOf(FS, ROOT, {})).toEqual({
      researchFirst: false,
    });
    expect(decisionSupersedesOn).not.toHaveBeenCalled();
  });

  it("refuses with the flag reader's message, with nothing filed, when the local overlay is malformed", async () => {
    vi.mocked(decisionSupersedesOn).mockRejectedValue(
      new FlagError("the local overlay is not valid JSON."),
    );

    const error = await briefOptionsOf(FS, ROOT, { supersedes: 2189 }).catch(
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(DecisionError);
    expect(error).toMatchObject({
      message: "the local overlay is not valid JSON.",
    });
  });
});

describe("supersedesOf: the earlier decision --supersedes names", () => {
  it("names no decision when the flag is absent, so the brief supersedes none", () => {
    expect(supersedesOf({})).toEqual({ options: {} });
  });

  it("reads a positive issue number as the brief's supersedes", () => {
    expect(supersedesOf({ supersedes: "2189" })).toEqual({
      options: { supersedes: 2189 },
    });
  });

  it.each(["0", "-1", "1.5", "2189x", ""])(
    "refuses --supersedes %j, which is not an issue number, naming the value and the fix",
    (raw) => {
      expect(supersedesOf({ supersedes: raw })).toEqual({
        error: `--supersedes "${raw}" is not an issue number: give the earlier decision's number alone, such as --supersedes 2189.`,
      });
    },
  );
});

describe("supersessionPorts: the earlier issue's labels through gh, and decision.superseded in the ledger", () => {
  it("reads the earlier issue's labels from gh, in the checkout, and names them", async () => {
    const { run, ports } = portsWith('{"labels":[{"name":"shape:decision"}]}');

    expect(await ports.issueLabels(2189)).toEqual({
      labels: ["shape:decision"],
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "2189", "--json", "labels"],
      { cwd: ROOT },
    );
  });

  it("refuses an issue gh cannot read, naming gh's reason and the fix", async () => {
    const { ports } = portsWith("", 1);

    expect(await ports.issueLabels(2189)).toEqual({
      error:
        "gh issue view #2189 failed: boom. Check `gh auth status` and that issue #2189 exists, then rerun.",
    });
  });

  it("refuses gh output that names no labels, saying the label cannot be checked", async () => {
    const { ports } = portsWith("{}");

    expect(await ports.issueLabels(2189)).toEqual({
      error:
        "gh issue view printed no labels for #2189, so its shape:decision label cannot be checked. Check the issue on GitHub, then rerun.",
    });
  });

  it("records decision.superseded with the new issue, the earlier one and the clock's time", async () => {
    const { ports, ledgerRecord } = portsWith("{}");

    expect(await ports.supersede({ number: 2600, supersedes: 2189 })).toEqual({
      ok: true,
    });
    expect(ledgerRecord).toHaveBeenCalledWith({
      source: "claude",
      kind: "decision.superseded",
      occurredAt: "2026-11-30T10:00:00.000Z",
      number: 2600,
      supersedes: 2189,
    });
  });
});

describe("supersessionPorts: the cached supersessions after a supersede", () => {
  it("forgets the cached supersessions of its ledger once decision.superseded is recorded", async () => {
    const { ledger } = fakeLedger([]);
    const command = contextWith({
      clock: { now: () => new Date("2026-11-30T10:00:00Z") },
    });

    expect(
      await supersessionPorts(command, ROOT, ledger).supersede({
        number: 2600,
        supersedes: 2189,
      }),
    ).toEqual({ ok: true });
    expect(forgetSupersessions).toHaveBeenCalledWith(ledger);
  });

  it("keeps the cached supersessions when the ledger refuses the event", async () => {
    const { ledger } = fakeLedger([], {
      ok: false,
      field: "supersedes",
      message: "the ledger is full.",
    });
    const command = contextWith({
      clock: { now: () => new Date("2026-11-30T10:00:00Z") },
    });

    expect(
      await supersessionPorts(command, ROOT, ledger).supersede({
        number: 2600,
        supersedes: 2189,
      }),
    ).toEqual({ ok: false, message: "the ledger is full." });
    expect(forgetSupersessions).not.toHaveBeenCalled();
  });

  it("returns the ledger's refusal as its message, so the brief says the event was not recorded", async () => {
    const { ports } = portsWith("{}", 0, {
      ok: false,
      field: "supersedes",
      message: "the ledger is full.",
    });

    expect(await ports.supersede({ number: 2600, supersedes: 2189 })).toEqual({
      ok: false,
      message: "the ledger is full.",
    });
  });
});

describe("briefOptionsOf: decision-brief-dedupe", () => {
  beforeEach(() => {
    vi.mocked(decisionResearchFirstOn).mockResolvedValue(false);
    vi.mocked(decisionBriefDedupeOn).mockResolvedValueOnce(true);
  });

  it("asks postBrief to dedupe while the flag is on", async () => {
    expect(await briefOptionsOf(FS, ROOT, {})).toEqual({
      researchFirst: false,
      dedupe: true,
    });
  });
});
