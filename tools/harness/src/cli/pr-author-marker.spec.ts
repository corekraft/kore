import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorMarker,
  JudgeError,
  lightPathOn,
  loopSelfChangeOn,
  readAuthors,
} from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { contextWith } from "./command-support.js";
import { openedBody, withAuthorMarker } from "./pr-author-marker.js";

vi.mock("../judge/index.js");
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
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

describe("a writer's author line is added beside the others and replaces none", () => {
  const EARLIER =
    "<!-- loop-change-author session=w0 model=claude-sonnet-5-5 -->";
  const withEarlier = (env: Record<string, string> = ENV) =>
    withAuthorMarker(
      contextWith({ env, fs: {} }, {}, false),
      `sender: writer w1 (pr open)\n${EARLIER}\nSummary.\n`,
      "123",
    );

  it("keeps an earlier writer's author line and adds its own", async () => {
    vi.mocked(readAuthors).mockReturnValue([
      { session: "w0", model: "claude-sonnet-5-5" },
    ]);
    expect(await withEarlier()).toBe(
      `sender: writer w1 (pr open)\nMARK\n${EARLIER}\nSummary.\n`,
    );
  });

  it("adds no second line when its own author line is already there", async () => {
    vi.mocked(readAuthors).mockReturnValue([
      { session: "w1", model: "claude-haiku-5-5" },
    ]);
    expect(await marked("123")).toBe(BODY);
  });
});
