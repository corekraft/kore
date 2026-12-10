import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Ledger } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { ghCallFields } from "./github-calls.js";
import { recordEvent } from "./ledger-event.js";

vi.mock("node:path");
vi.mock("../ledger/index.js");
vi.mock("../runtime/index.js");
vi.mock("./guard-identity.js");
vi.mock("./github-calls.js");

const MAIN = "/repo";
const LEDGER_PATH = "/repo/.kore/ledger.jsonl";
const NOW = new Date("2026-12-09T10:00:00.000Z");
const CALL = {
  session_id: "writer-4410",
  tool_name: "Bash",
  tool_input: { command: "gh pr checks 12" },
};

const deps = {
  env: { KORE_ROLE: "writer" },
  clock: { now: () => NOW },
  fs: {},
  ids: {},
} as unknown as CliDeps;

const recorded = () => vi.spyOn(Ledger.prototype, "record");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ghCallFields).mockReturnValue([]);
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  vi.mocked(join).mockReturnValue(LEDGER_PATH);
  vi.spyOn(Ledger.prototype, "list").mockResolvedValue({
    events: [],
    skipped: 0,
  });
  recorded().mockResolvedValue({
    ok: false,
    field: "label",
    message: "stubbed",
  });
});

describe("recordEvent: a tool end also records each gh call it made", () => {
  it("appends one github.call per gh call, carrying the session, the clock time and the role", async () => {
    vi.mocked(ghCallFields).mockReturnValue([
      { label: "pr checks", role: "writer" },
    ]);

    await recordEvent(deps, "tool.end", CALL, "success");

    expect(ghCallFields).toHaveBeenCalledWith(CALL, deps.env);
    expect(recorded().mock.calls[1]?.[0]).toEqual({
      source: "claude",
      kind: "github.call",
      occurredAt: NOW.toISOString(),
      session: "writer-4410",
      label: "pr checks",
      role: "writer",
    });
  });

  it("keeps the tool name and the outcome off a github.call, since only a tool event carries them", async () => {
    vi.mocked(ghCallFields).mockReturnValue([{ label: "pr checks" }]);

    await recordEvent(deps, "tool.end", CALL, "failure");

    expect(recorded().mock.calls[1]?.[0]).not.toHaveProperty("tool");
    expect(recorded().mock.calls[1]?.[0]).not.toHaveProperty("outcome");
  });

  it("appends the tool end first, then one github.call for each gh call", async () => {
    vi.mocked(ghCallFields).mockReturnValue([
      { label: "pr checks" },
      { label: "run list" },
    ]);

    await recordEvent(deps, "tool.end", CALL, "success");

    expect(recorded().mock.calls).toMatchObject([
      [{ kind: "tool.end" }],
      [{ kind: "github.call" }],
      [{ kind: "github.call" }],
    ]);
  });

  it("records no github.call when the Bash call ran no gh command", async () => {
    vi.mocked(ghCallFields).mockReturnValue([]);

    await recordEvent(deps, "tool.end", CALL, "success");

    expect(recorded()).toHaveBeenCalledTimes(1);
  });

  it("asks for gh calls only on a tool end, so a tool start is never counted twice", async () => {
    await recordEvent(deps, "tool.start", CALL);

    expect(ghCallFields).not.toHaveBeenCalled();
  });
});
