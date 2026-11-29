import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief, type BriefResult } from "./brief.js";
import { briefFixture } from "./brief-support.js";
import { DecisionError } from "./decision.js";
import { matchedBy } from "./matcher.js";
import { parseWriterMarker, type Writer } from "./markers.js";
import type { IssueComment } from "./verdict-ports.js";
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

// recordVerdictRoute runs after a verdict is posted (#2254): it reads the brief and the comments on the
// brief issue from GitHub, checks the brief against its writer, and records decision.route-checked beside
// the challenger's door, once per verdict. The brief parser, matcher, writer marker and route check are
// mocked (ADR 0098).

const ISSUE = 2241;
const URL = "https://github.com/corekraft/kore/issues/2241#issuecomment-3";
const BRIEF = "the brief issue body as GitHub holds it";
const COMMENT: IssueComment = {
  body: "the verdict on the issue as GitHub holds it",
  url: "https://github.com/corekraft/kore/issues/2241#issuecomment-2",
};
const AUTHOR: Writer = {
  role: "researcher",
  session: "decide-2241",
  model: "claude-sonnet-5-5",
};
const PARSED: BriefResult = {
  brief: briefFixture({
    question: "Which store holds the backups?",
    recommendation: "A",
  }),
};
const DIGEST = "b".repeat(64);
const SESSION = "challenge-2241";
const POSTED: PostedRoute = {
  issue: ISSUE,
  url: URL,
  door: "two-way",
  session: SESSION,
  digest: DIGEST,
};
const RERUN = "`harness decision post verdict --issue 2241`";

function portsFor() {
  const brief = vi.fn<RoutePorts["brief"]>(() => Promise.resolve(BRIEF));
  const comments = vi.fn<RoutePorts["comments"]>(() =>
    Promise.resolve([COMMENT]),
  );
  const recorded = vi.fn<RoutePorts["recorded"]>(() => Promise.resolve(false));
  const recordRoute = vi.fn<RoutePorts["recordRoute"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: RoutePorts = { brief, comments, recorded, recordRoute };
  return { ports, brief, comments, recorded, recordRoute };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
  vi.mocked(parseBrief).mockReturnValue(PARSED);
  vi.mocked(matchedBy).mockReturnValue(undefined);
  vi.mocked(checkRoute).mockReturnValue({ route: "two-way", reasons: [] });
});

describe("recordVerdictRoute: what is read and checked", () => {
  it("reads the brief and the comments on the brief issue", async () => {
    const { ports, brief, comments } = portsFor();

    await recordVerdictRoute(ports, POSTED);

    expect(brief).toHaveBeenCalledWith(ISSUE);
    expect(comments).toHaveBeenCalledWith(ISSUE);
  });

  it("checks the brief against the author its writer marker names, with the comments' bodies as GitHub holds them", async () => {
    const { ports } = portsFor();

    await recordVerdictRoute(ports, POSTED);

    expect(checkRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        brief: PARSED,
        issue: ISSUE,
        author: "decide-2241",
        verdicts: [COMMENT.body],
      }),
    );
  });
});

describe("recordVerdictRoute: what is recorded", () => {
  it("records decision.route-checked with the check's door beside the challenger's, under the verdict's session and digest", async () => {
    vi.mocked(checkRoute).mockReturnValue({ route: "one-way", reasons: [] });
    const { ports, recordRoute } = portsFor();

    await recordVerdictRoute(ports, POSTED);

    expect(recordRoute).toHaveBeenCalledWith({
      number: ISSUE,
      checkDoor: "one-way",
      challengerDoor: "two-way",
      session: SESSION,
      digest: DIGEST,
    });
  });

  it("records a two-way check beside a one-way challenger, so the audit can compare them", async () => {
    const { ports, recordRoute } = portsFor();

    await recordVerdictRoute(ports, { ...POSTED, door: "one-way" });

    expect(recordRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        checkDoor: "two-way",
        challengerDoor: "one-way",
      }),
    );
  });
});

describe("recordVerdictRoute: a rerun records only the route still missing", () => {
  it("posts nothing and checks nothing when the route is already recorded for this verdict", async () => {
    const { ports, brief, comments, recordRoute, recorded } = portsFor();
    recorded.mockResolvedValueOnce(true);

    await recordVerdictRoute(ports, POSTED);

    expect(recorded).toHaveBeenCalledWith(
      "decision.route-checked",
      ISSUE,
      SESSION,
      DIGEST,
    );
    expect(brief).not.toHaveBeenCalled();
    expect(comments).not.toHaveBeenCalled();
    expect(recordRoute).not.toHaveBeenCalled();
  });

  it("records the route once when it is still missing, after the verdict is already on record", async () => {
    const { ports, recordRoute } = portsFor();

    await recordVerdictRoute(ports, POSTED);

    expect(recordRoute).toHaveBeenCalledTimes(1);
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

  it("names the rerun command, and that it posts nothing, when its route check is not recorded", async () => {
    const { ports, recordRoute } = portsFor();
    recordRoute.mockResolvedValueOnce({
      ok: false,
      message: "the ledger is full.",
    });

    await expect(recordVerdictRoute(ports, POSTED)).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${URL}, but its route check was not recorded: the ledger is full. Rerun ${RERUN} with the same verdict on stdin: it posts nothing and records only the route.`,
      ),
    );
  });

  it("names the rerun command when the brief cannot be read after the post, and says the route is not recorded", async () => {
    const { ports, recordRoute, brief } = portsFor();
    brief.mockRejectedValueOnce(
      new DecisionError("gh issue view failed for issue #2241: HTTP 500"),
    );

    await expect(recordVerdictRoute(ports, POSTED)).rejects.toThrow(
      /The verdict was posted at .* but its route could not be checked, so decision\.route-checked was not recorded[\s\S]*then rerun `harness decision post verdict --issue 2241` with the same verdict on stdin[\s\S]*HTTP 500/,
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
