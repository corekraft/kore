import { beforeEach, describe, expect, it, vi } from "vitest";
import { readerAppToken } from "../session/index.js";
import { fakeContext } from "./command-support.js";
import { ghReaderCommands } from "./gh-reader-commands.js";

vi.mock("../session/index.js", () => ({ readerAppToken: vi.fn() }));

const TOKEN = "ghs_readertoken";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("gh-reader token", () => {
  it("prints the minted token and nothing else", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({ token: TOKEN });
    const { context, out, err } = fakeContext();

    expect(await ghReaderCommands["token"]?.run(context)).toBe(0);
    expect(out()).toBe(`${TOKEN}\n`);
    expect(err()).toBe("");
  });

  it("prints the actionable error on stderr and no token when the mint fails", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({
      error: "The reader identity is missing. Create it with the wizard.",
    });
    const { context, out, err } = fakeContext();

    expect(await ghReaderCommands["token"]?.run(context)).toBe(1);
    expect(out()).toBe("");
    expect(err()).toContain("The reader identity is missing");
  });
});
