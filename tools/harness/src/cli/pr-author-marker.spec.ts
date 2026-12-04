import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorMarker, JudgeError, loopSelfChangeOn } from "../judge/index.js";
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
  vi.mocked(authorMarker).mockReturnValue("MARK");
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
