import { beforeEach, describe, expect, it, vi } from "vitest";
import { readerAppToken } from "../session/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { ghReaderCommands } from "./gh-reader-commands.js";

vi.mock("../session/index.js", () => ({ readerAppToken: vi.fn() }));

const TOKEN = "ghs_readertoken";

const bucket = (remaining: number, used: number, reset = 1000) => ({
  limit: 5000,
  remaining,
  used,
  reset,
});

const reading = (core: object, graphql: object = core): RunResult => ({
  stdout: JSON.stringify({ core, graphql }),
  stderr: "",
  code: 0,
});

function runnerAnswering(owner: RunResult, reader: RunResult) {
  return vi.fn<Runner["run"]>((_command, _args, options) =>
    Promise.resolve(options?.env?.["GH_TOKEN"] === TOKEN ? reader : owner),
  );
}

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

describe("gh-reader limits", () => {
  it("reports the remaining limit of the current login beside the reader's", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({ token: TOKEN });
    const run = runnerAnswering(
      reading(bucket(4505, 495), bucket(4900, 100)),
      reading(bucket(5000, 0), bucket(5000, 0)),
    );
    const { context, out } = fakeContext();
    context.deps.runner = { run };

    expect(await ghReaderCommands["limits"]?.run(context)).toBe(0);
    expect(out()).toContain("current login: core 4505/5000");
    expect(out()).toContain("graphql 4900/5000");
    expect(out()).toContain("kore-reader: core 5000/5000");
  });

  it("reads the current login with the wrapper off, so the reading is not the reader's", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({ token: TOKEN });
    const run = runnerAnswering(
      reading(bucket(4505, 495)),
      reading(bucket(5000, 0)),
    );
    const { context } = fakeContext();
    context.deps.runner = { run };

    await ghReaderCommands["limits"]?.run(context);

    const owner = run.mock.calls.find(
      ([, , options]) => options?.env?.["GH_TOKEN"] !== TOKEN,
    );
    expect(owner?.[0]).toBe("gh");
    expect(owner?.[2]?.env?.["KORE_GH_READER"]).toBe("off");
  });

  it("gives the two readings as JSON for a later comparison", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({ token: TOKEN });
    const run = runnerAnswering(
      reading(bucket(4505, 495)),
      reading(bucket(5000, 0)),
    );
    const { context, out } = fakeContext({ json: true });
    context.deps.runner = { run };

    await ghReaderCommands["limits"]?.run(context);

    const body = JSON.parse(out()) as Record<string, Record<string, unknown>>;
    expect(body["currentLogin"]?.["core"]).toEqual(bucket(4505, 495));
    expect(body["reader"]?.["core"]).toEqual(bucket(5000, 0));
  });
});

describe("gh-reader limits against an earlier reading", () => {
  it("states what each side spent since an earlier reading", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({ token: TOKEN });
    const run = runnerAnswering(
      reading(bucket(4400, 600)),
      reading(bucket(4950, 50)),
    );
    const before = JSON.stringify({
      currentLogin: { core: bucket(4500, 500), graphql: bucket(4500, 500) },
      reader: { core: bucket(5000, 0), graphql: bucket(5000, 0) },
    });
    const { context, out } = fakeContext({ options: { before } });
    context.deps.runner = { run };

    await ghReaderCommands["limits"]?.run(context);

    expect(out()).toContain("current login spent 100 core");
    expect(out()).toContain("kore-reader spent 50 core");
  });

  it("says the readings are not comparable once the window reset between them", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({ token: TOKEN });
    const run = runnerAnswering(
      reading(bucket(4900, 100, 2000)),
      reading(bucket(5000, 0, 2000)),
    );
    const before = JSON.stringify({
      currentLogin: { core: bucket(4500, 500), graphql: bucket(4500, 500) },
      reader: { core: bucket(5000, 0), graphql: bucket(5000, 0) },
    });
    const { context, out } = fakeContext({ options: { before } });
    context.deps.runner = { run };

    await ghReaderCommands["limits"]?.run(context);

    expect(out()).toContain("window reset between the two readings");
    expect(out()).not.toContain("spent");
  });

  it("refuses a --before that is not the JSON this command printed", async () => {
    const { context, err } = fakeContext({ options: { before: "yesterday" } });

    expect(await ghReaderCommands["limits"]?.run(context)).toBe(2);
    expect(err()).toContain("harness gh-reader limits --json");
  });

  it("names the failing side and how to fix it when the current login's reading fails", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({ token: TOKEN });
    const run = runnerAnswering(
      { stdout: "", stderr: "gh: not logged in", code: 1 },
      reading(bucket(5000, 0)),
    );
    const { context, err } = fakeContext();
    context.deps.runner = { run };

    expect(await ghReaderCommands["limits"]?.run(context)).toBe(1);
    expect(err()).toContain("current login");
    expect(err()).toContain("gh auth status");
  });

  it("stops with the mint error when the reader token cannot be minted", async () => {
    vi.mocked(readerAppToken).mockResolvedValue({
      error: "The reader identity is missing.",
    });
    const run = runnerAnswering(
      reading(bucket(4505, 495)),
      reading(bucket(5000, 0)),
    );
    const { context, err } = fakeContext();
    context.deps.runner = { run };

    expect(await ghReaderCommands["limits"]?.run(context)).toBe(1);
    expect(err()).toContain("The reader identity is missing.");
  });
});
