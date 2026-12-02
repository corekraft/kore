import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  ASK_OUTSIDE_FLAG,
  askOutsideProductOn,
  counterArgumentsOf,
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
const VERDICT_URL =
  "https://github.com/corekraft/kore/issues/878#issuecomment-2";
const BRIEF: IssueRead = {
  body: "BRIEF BODY",
  comments: [{ body: "VERDICT COMMENT", url: VERDICT_URL }],
};
const NO_VERDICT = `Brief #878 has no counted outside-product verdict, so the question is not posted. Have a challenger outside the product give its verdict with \`harness decision post verdict --outside-product --issue 878 < verdict.md\`, naming its strongest counter-argument, then rerun this ask.`;
const IN_PRODUCT: Writer = {
  role: "reviewer",
  session: "reviewer-inside",
  model: "claude-sonnet-5-5",
};

/** A readable one-way verdict on brief 878 from the given writer; a test varies only the brief, the flag and the counter-argument. */
function verdictOf(
  writer: Writer,
  overrides: {
    brief?: number;
    outsideProduct?: boolean;
    counterArgument?: string;
  } = {},
): { writer: Writer; verdict: Verdict } {
  const verdict: Verdict = {
    brief: overrides.brief ?? 878,
    counterArgument:
      overrides.counterArgument ?? "The token is shared with the release bot.",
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
        {
          body: "BRIEF",
          comments: [
            { body: "noise", url: "u1" },
            { body: "verdict", url: "u2" },
          ],
        },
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
      outsideProductRefusal(
        { body: "BRIEF", comments: [{ body: "noise", url: "u1" }] },
        878,
      ),
    ).toBe(NO_VERDICT);
  });
});

describe("counterArgumentsOf", () => {
  it("quotes nothing for an issue with no writer marker, since it is no brief", () => {
    expect(counterArgumentsOf(BRIEF, 878)).toEqual([]);
    expect(parseVerdict).not.toHaveBeenCalled();
  });

  it("quotes the counted outside-product verdict's counter-argument, verbatim, with its challenger session and URL", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(verdictOf(CHALLENGER));

    expect(counterArgumentsOf(BRIEF, 878)).toEqual([
      {
        perspective: "outside-product",
        session: "challenger-outside",
        url: VERDICT_URL,
        counterArgument: "The token is shared with the release bot.",
      },
    ]);
  });

  it("keeps a multi-line counter-argument as given, without cutting it", () => {
    const text = "First line.\n\nSecond line, still on it.";
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(
      verdictOf(CHALLENGER, { counterArgument: text }),
    );

    expect(counterArgumentsOf(BRIEF, 878)).toEqual([
      expect.objectContaining({ counterArgument: text }),
    ]);
  });
});

describe("counterArgumentsOf with an in-product verdict", () => {
  it("also quotes the in-product verdict's counter-argument, with its URL, when it differs from the outside one", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict)
      .mockReturnValueOnce(verdictOf(CHALLENGER))
      .mockReturnValueOnce(
        verdictOf(IN_PRODUCT, {
          outsideProduct: false,
          counterArgument: "The release bot reads it only at boot.",
        }),
      );

    expect(
      counterArgumentsOf(
        {
          body: "BRIEF",
          comments: [
            { body: "outside", url: VERDICT_URL },
            {
              body: "in product",
              url: "https://github.com/corekraft/kore/issues/878#issuecomment-3",
            },
          ],
        },
        878,
      ),
    ).toEqual([
      {
        perspective: "outside-product",
        session: "challenger-outside",
        url: VERDICT_URL,
        counterArgument: "The token is shared with the release bot.",
      },
      {
        perspective: "in-product",
        session: "reviewer-inside",
        url: "https://github.com/corekraft/kore/issues/878#issuecomment-3",
        counterArgument: "The release bot reads it only at boot.",
      },
    ]);
  });

  it("does not quote the in-product verdict when its counter-argument is the same as the outside one", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict)
      .mockReturnValueOnce(verdictOf(CHALLENGER))
      .mockReturnValueOnce(verdictOf(IN_PRODUCT, { outsideProduct: false }));

    expect(
      counterArgumentsOf(
        {
          body: "BRIEF",
          comments: [
            { body: "outside", url: VERDICT_URL },
            { body: "in product", url: "u3" },
          ],
        },
        878,
      ),
    ).toEqual([expect.objectContaining({ perspective: "outside-product" })]);
  });
});

describe("counterArgumentsOf quotes only other sessions' verdicts on this brief", () => {
  it("quotes no verdict from the brief's own session", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(verdictOf(AUTHOR));

    expect(counterArgumentsOf(BRIEF, 878)).toEqual([]);
  });

  it("quotes no verdict on another brief", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
    vi.mocked(parseVerdict).mockReturnValue(
      verdictOf(CHALLENGER, { brief: 999 }),
    );

    expect(counterArgumentsOf(BRIEF, 878)).toEqual([]);
  });

  it("quotes nothing when no comment is a readable verdict", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);

    expect(counterArgumentsOf(BRIEF, 878)).toEqual([]);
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
