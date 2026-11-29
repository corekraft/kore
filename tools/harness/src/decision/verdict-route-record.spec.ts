import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief, type BriefResult, type DecisionBrief } from "./brief.js";
import { DecisionError } from "./decision.js";
import { matchedBy } from "./matcher.js";
import { parseWriterMarker, type Writer } from "./markers.js";
import { checkRoute } from "./two-way-check.js";
import {
  recordVerdictRoute,
  type PostedRoute,
  type RoutePorts,
} from "./verdict-route.js";

vi.mock("./brief.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./brief.js")>()),
  parseBrief: vi.fn(),
}));
vi.mock("./matcher.js", () => ({
  matchedBy: vi.fn(),
}));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./two-way-check.js", () => ({
  checkRoute: vi.fn(),
}));

// recordVerdictRoute runs after a verdict is posted (#2254): it reads the brief and the verdicts on record
// from GitHub, checks the brief against its writer, and records decision.route-checked beside the
// challenger's door. The brief parser, matcher, writer marker and route check are mocked (ADR 0098).

const ISSUE = 2241;
const URL = "https://github.com/corekraft/kore/issues/2241#issuecomment-3";
const BRIEF = "the brief issue body as GitHub holds it";
const VERDICT = "the verdict on the issue as GitHub holds it";
const AUTHOR: Writer = {
  role: "researcher",
  session: "decide-2241",
  model: "claude-sonnet-5-5",
};
const PARSED: BriefResult = {
  brief: {
    question: "Which store holds the backups?",
    recommendation: "A",
  } as DecisionBrief,
};
const POSTED: PostedRoute = { issue: ISSUE, url: URL, door: "two-way" };

function portsFor() {
  const brief = vi.fn<RoutePorts["brief"]>(() => Promise.resolve(BRIEF));
  const verdicts = vi.fn<RoutePorts["verdicts"]>(() =>
    Promise.resolve([VERDICT]),
  );
  const recordRoute = vi.fn<RoutePorts["recordRoute"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: RoutePorts = { brief, verdicts, recordRoute };
  return { ports, brief, verdicts, recordRoute };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
  vi.mocked(parseBrief).mockReturnValue(PARSED);
  vi.mocked(matchedBy).mockReturnValue(undefined);
  vi.mocked(checkRoute).mockReturnValue({ route: "two-way", reasons: [] });
});

describe("recordVerdictRoute: what is read and checked", () => {
  it("reads the brief and the verdicts on record from the brief issue", async () => {
    const { ports, brief, verdicts } = portsFor();

    await recordVerdictRoute(ports, POSTED);

    expect(brief).toHaveBeenCalledWith(ISSUE);
    expect(verdicts).toHaveBeenCalledWith(ISSUE);
  });

  it("checks the brief against the author its writer marker names, with the verdicts as GitHub holds them", async () => {
    const { ports } = portsFor();

    await recordVerdictRoute(ports, POSTED);

    expect(checkRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        brief: PARSED,
        issue: ISSUE,
        author: "decide-2241",
        verdicts: [VERDICT],
      }),
    );
  });
});

describe("recordVerdictRoute: what is recorded", () => {
  it("records decision.route-checked with the check's door beside the challenger's", async () => {
    vi.mocked(checkRoute).mockReturnValue({ route: "one-way", reasons: [] });
    const { ports, recordRoute } = portsFor();

    await recordVerdictRoute(ports, POSTED);

    expect(recordRoute).toHaveBeenCalledWith({
      number: ISSUE,
      checkDoor: "one-way",
      challengerDoor: "two-way",
    });
  });

  it("records a two-way check beside a one-way challenger, so the audit can compare them", async () => {
    const { ports, recordRoute } = portsFor();

    await recordVerdictRoute(ports, { ...POSTED, door: "one-way" });

    expect(recordRoute).toHaveBeenCalledWith({
      number: ISSUE,
      checkDoor: "two-way",
      challengerDoor: "one-way",
    });
  });
});

describe("recordVerdictRoute: refusals", () => {
  it("refuses a brief with no writer marker, since the check cannot name its author, with nothing recorded", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue(undefined);
    const { ports, recordRoute } = portsFor();

    await expect(recordVerdictRoute(ports, POSTED)).rejects.toThrow(
      /Brief #2241 carries no writer marker/,
    );

    expect(recordRoute).not.toHaveBeenCalled();
  });

  it("says the verdict was posted and not to post it again, when its route check is not recorded", async () => {
    const { ports, recordRoute } = portsFor();
    recordRoute.mockResolvedValueOnce({
      ok: false,
      message: "the ledger is full.",
    });

    await expect(recordVerdictRoute(ports, POSTED)).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${URL}, but its route check was not recorded: the ledger is full. Do not post it again.`,
      ),
    );
  });

  it("says the verdict stands and must not be posted again, when the brief cannot be read after the post", async () => {
    const { ports, recordRoute, brief } = portsFor();
    brief.mockRejectedValueOnce(
      new DecisionError("gh issue view failed for issue #2241: HTTP 500"),
    );

    await expect(recordVerdictRoute(ports, POSTED)).rejects.toThrow(
      /The verdict was posted at .* but its route could not be checked[\s\S]*Do not post the verdict again[\s\S]*HTTP 500/,
    );

    expect(recordRoute).not.toHaveBeenCalled();
  });

  it("lets an error that is not a refusal through unchanged", async () => {
    const { ports, brief } = portsFor();
    brief.mockRejectedValueOnce(new Error("the socket closed"));

    const failure = recordVerdictRoute(ports, POSTED);

    await expect(failure).rejects.toThrow("the socket closed");
    await expect(failure).rejects.not.toBeInstanceOf(DecisionError);
  });
});
