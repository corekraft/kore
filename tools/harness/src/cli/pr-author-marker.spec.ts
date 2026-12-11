import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorMarker,
  JudgeError,
  lightPathOn,
  loopSelfChangeOn,
  readAuthors,
} from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import { contextWith } from "./command-support.js";
import {
  evidenceSigned,
  openedBody,
  withAuthorLine,
  withAuthorMarker,
  writerAuthorOf,
} from "./pr-author-marker.js";

vi.mock("../judge/index.js");
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const BODY = "sender: writer w1 (pr open)\nSummary.\n";
const ENV = {
  KORE_ROLE: "writer",
  KORE_AGENT: "w1",
  KORE_MODEL: "claude-haiku-5-5",
};

const marked = (idea: string | undefined, env: Record<string, string> = ENV) =>
  withAuthorMarker(contextWith({ env, fs: {} }, {}, false), BODY, idea);

beforeEach(() => {
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(loopSelfChangeOn).mockResolvedValue(true);
  vi.mocked(lightPathOn).mockResolvedValue(false);
  vi.mocked(authorMarker).mockReturnValue("MARK");
  vi.mocked(readAuthors).mockReturnValue([]);
});

describe("a writer adds its author line and replaces none", () => {
  const OTHER = "sender: writer w2 (pr evidence)\nHAIKU LINE\nSummary.\n";

  it("keeps the author line of another writer and adds its own after the sender", () => {
    vi.mocked(readAuthors).mockReturnValue([
      { session: "w1", model: "claude-haiku-5-5" },
    ]);
    expect(
      withAuthorLine(OTHER, { session: "w2", model: "claude-sonnet-5-5" }),
    ).toBe("sender: writer w2 (pr evidence)\nMARK\nHAIKU LINE\nSummary.\n");
  });

  it("leaves the body as it is when the session's own line is already there", () => {
    vi.mocked(readAuthors).mockReturnValue([
      { session: "w2", model: "claude-sonnet-5-5" },
    ]);
    expect(
      withAuthorLine(OTHER, { session: "w2", model: "claude-sonnet-5-5" }),
    ).toBe(OTHER);
  });
});

describe("pr evidence signs the body with the writer's author line", () => {
  const EVIDENCE = "sender: writer w1 (pr open)\nSummary.\n";

  it("adds the writer's line, then strips the old sender before it signs", () => {
    vi.mocked(withoutSender).mockReturnValue("MARK\nSummary.\n");
    vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
    expect(
      evidenceSigned(ENV, EVIDENCE, {
        session: "w2",
        model: "claude-sonnet-5-5",
      }),
    ).toEqual({ body: "SIGNED" });
    expect(withoutSender).toHaveBeenCalledWith(
      "sender: writer w1 (pr open)\nMARK\nSummary.\n",
    );
    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "pr evidence",
      "MARK\nSummary.\n",
    );
  });

  it("signs the body without an author line when no writer session names one", () => {
    vi.mocked(withoutSender).mockReturnValue("Summary.\n");
    vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
    evidenceSigned(ENV, EVIDENCE, undefined);
    expect(withoutSender).toHaveBeenCalledWith(EVIDENCE);
    expect(signedBody).toHaveBeenCalledWith(ENV, "pr evidence", "Summary.\n");
  });
});

describe("a writer session gets its author line for pr evidence", () => {
  const WRITER_ENV = { ...ENV, KORE_ROLE: "writer" };

  it("gives the writer's session and model while loop-self-change is on", async () => {
    expect(
      await writerAuthorOf(contextWith({ env: WRITER_ENV, fs: {} }, {}, false)),
    ).toEqual({
      session: "w1",
      model: "claude-haiku-5-5",
    });
  });

  it("gives the writer's session and model while light-path is on", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    vi.mocked(lightPathOn).mockResolvedValue(true);
    expect(
      await writerAuthorOf(contextWith({ env: WRITER_ENV, fs: {} }, {}, false)),
    ).toEqual({
      session: "w1",
      model: "claude-haiku-5-5",
    });
  });

  it("gives nothing to a session that is not a writer", async () => {
    expect(
      await writerAuthorOf(
        contextWith(
          { env: { ...WRITER_ENV, KORE_ROLE: "challenger" }, fs: {} },
          {},
          false,
        ),
      ),
    ).toBeUndefined();
  });

  it("gives nothing while both flags are off", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    expect(
      await writerAuthorOf(contextWith({ env: WRITER_ENV, fs: {} }, {}, false)),
    ).toBeUndefined();
  });
});

describe("pr open records the author's model for the challenger check", () => {
  it("writes the author marker after the sender line", async () => {
    expect(await marked("123")).toBe(
      "sender: writer w1 (pr open)\nMARK\nSummary.\n",
    );
    expect(authorMarker).toHaveBeenCalledWith({
      session: "w1",
      model: "claude-haiku-5-5",
    });
  });

  it("leaves the body as it is while the flag is off", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    expect(await marked("123")).toBe(BODY);
  });

  it("leaves a PR that names no idea as it is", async () => {
    expect(await marked(undefined)).toBe(BODY);
  });

  it("leaves the body as it is when the session names no model", async () => {
    expect(await marked("123", { ...ENV, KORE_MODEL: "" })).toBe(BODY);
  });
});

describe("pr open records the author while the light-path flag is on", () => {
  it("writes the author marker for a PR that names no idea", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    vi.mocked(lightPathOn).mockResolvedValue(true);
    expect(await marked(undefined)).toBe(
      "sender: writer w1 (pr open)\nMARK\nSummary.\n",
    );
  });

  it("writes the author marker while loop-self-change is off", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    vi.mocked(lightPathOn).mockResolvedValue(true);
    expect(await marked("123")).toBe(
      "sender: writer w1 (pr open)\nMARK\nSummary.\n",
    );
  });

  it("leaves the body as it is with no idea while both flags are off, as before", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    expect(await marked(undefined)).toBe(BODY);
  });
});

describe("pr open signs the body before it records the author", () => {
  const context = contextWith({ env: ENV, fs: {} }, {}, false);

  it("writes the sender line, then the marker", async () => {
    vi.mocked(signedBody).mockReturnValue({ body: BODY });
    expect(await openedBody(context, "Summary.\n", "123")).toBe(
      "sender: writer w1 (pr open)\nMARK\nSummary.\n",
    );
  });

  it("refuses a body the signer refuses", async () => {
    vi.mocked(signedBody).mockReturnValue({ error: "refused" });
    await expect(openedBody(context, "x", "123")).rejects.toThrow(JudgeError);
  });
});
