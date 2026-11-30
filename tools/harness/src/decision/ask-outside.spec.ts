import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  ASK_OUTSIDE_FLAG,
  askOutsideProductOn,
  outsideProductRefusal,
  type IssueRead,
} from "./ask-outside.js";
import {
  parseVerdict,
  parseWriterMarker,
  type Verdict,
  type Writer,
} from "./markers.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));

const AUTHOR: Writer = {
  role: "writer",
  session: "writer-brief",
  model: "claude-haiku-5-5",
};
const CHALLENGER: Writer = {
  role: "challenger",
  session: "challenger-outside",
  model: "claude-sonnet-5-5",
};
const BRIEF: IssueRead = { body: "BRIEF BODY", comments: ["VERDICT COMMENT"] };
const NO_VERDICT = `Brief #878 has no counted outside-product verdict, so the question is not posted. Have a challenger outside the product give its verdict with \`harness decision post verdict --outside-product --issue 878 < verdict.md\`, naming its strongest counter-argument, then rerun this ask.`;

/** A readable one-way verdict on brief 878 from the given writer; a test varies only the brief and the outside-product flag. */
function verdictOf(
  writer: Writer,
  overrides: { brief?: number; outsideProduct?: boolean } = {},
): { writer: Writer; verdict: Verdict } {
  const verdict: Verdict = {
    brief: overrides.brief ?? 878,
    counterArgument: "The token is shared with the release bot.",
    escalates: false,
    outsideProduct: overrides.outsideProduct ?? true,
    digest: "a".repeat(64),
    door: "one-way",
  };
  return { writer, verdict };
}

// The file system is read only through the mocked overlay, so each method throws: a read that reached
// the file system would fail the test.
const untouched = (): never => {
  throw new Error(
    "the outside-product flag reads no file: its overlay is mocked",
  );
};
const fs: FileSystem = {
  readLines: untouched,
  readFile: untouched,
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

/** A local overlay whose features map is the given one; its other fields are the reader's. */
function overlayWith(features: Record<string, boolean>): Overlay {
  return {
    environment: "local",
    path: "environments/local/environment.yaml",
    text: "",
    features,
  };
}

beforeEach(() => {
  vi.mocked(parseWriterMarker).mockReturnValue(undefined);
  vi.mocked(parseVerdict).mockReturnValue(undefined);
});

describe("outsideProductRefusal", () => {
  it("is undefined for an issue with no writer marker, since it is no brief", () => {
    expect(outsideProductRefusal(BRIEF, 878)).toBeUndefined();
    expect(parseVerdict).not.toHaveBeenCalled();
  });

  it("refuses a brief with no verdict on record, naming decision post verdict --outside-product and the issue", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);

    expect(outsideProductRefusal(BRIEF, 878)).toBe(NO_VERDICT);
  });

  it("counts a readable outside-product verdict from another session on this brief", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(verdictOf(CHALLENGER));

    expect(outsideProductRefusal(BRIEF, 878)).toBeUndefined();
    expect(parseVerdict).toHaveBeenCalledWith("VERDICT COMMENT");
  });

  it("counts a verdict only when it is one of several comments", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict)
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(verdictOf(CHALLENGER));

    expect(
      outsideProductRefusal(
        { body: "BRIEF", comments: ["noise", "verdict"] },
        878,
      ),
    ).toBeUndefined();
  });

  it("does not count a verdict from the brief's own session", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(verdictOf(AUTHOR));

    expect(outsideProductRefusal(BRIEF, 878)).toBe(NO_VERDICT);
  });

  it("does not count a verdict that is not outside the product", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(
      verdictOf(CHALLENGER, { outsideProduct: false }),
    );

    expect(outsideProductRefusal(BRIEF, 878)).toBe(NO_VERDICT);
  });

  it("does not count an outside-product verdict on another brief", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(
      verdictOf(CHALLENGER, { brief: 999 }),
    );

    expect(outsideProductRefusal(BRIEF, 878)).toBe(NO_VERDICT);
  });

  it("does not count a comment that is not a readable verdict", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);

    expect(
      outsideProductRefusal({ body: "BRIEF", comments: ["noise"] }, 878),
    ).toBe(NO_VERDICT);
  });
});

describe("askOutsideProductOn", () => {
  it("names the harness flag decision-ask-outside-product", () => {
    expect(ASK_OUTSIDE_FLAG).toBe("decision-ask-outside-product");
  });

  it("is on only when the local overlay sets decision-ask-outside-product to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-ask-outside-product": true }),
    );

    expect(await askOutsideProductOn(fs, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it("is off when the local overlay sets it to false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-ask-outside-product": false }),
    );

    expect(await askOutsideProductOn(fs, "/repo")).toBe(false);
  });

  it("is off when the local overlay does not name it", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));

    expect(await askOutsideProductOn(fs, "/repo")).toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue([]);

    expect(await askOutsideProductOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
