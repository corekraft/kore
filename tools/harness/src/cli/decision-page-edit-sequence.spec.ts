import { beforeEach, describe, expect, it, vi } from "vitest";
import { parsePage, publishPage, renderPage } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { pageCommands } from "./decision-page-commands.js";
import { pagePorts } from "./decision-page-ports.js";
import { bodyEditedAt } from "./decision-page-state.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  parsePage: vi.fn(),
  renderPage: vi.fn(
    (_content: unknown, _issue: string, edited?: string) =>
      `page edited=${edited ?? "none"}`,
  ),
  publishPage: vi.fn(),
}));
vi.mock("./decision-page-state.js", () => ({ bodyEditedAt: vi.fn() }));
vi.mock("./decision-page-ports.js", () => ({ pagePorts: vi.fn() }));

const CREATED = "2026-12-01T00:00:00Z";
const EDITED = "2026-12-03T08:00:00Z";
const CONTENT = { sentinel: "content", research: ["finding"] };
const PORTS = {
  issue: vi.fn(async () => ({ number: "3459", repo: "corekraft/kore" })),
};

let edited: string;

function publishOnce(): Promise<number> {
  const deps = {
    root: vi.fn(() => Promise.resolve("/repo")),
    fs: {
      readFile: vi.fn(async () => '{"page":true}'),
      writeFile: vi.fn(async () => undefined),
    },
    runner: { run: vi.fn() },
    cwd: "/work",
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: {},
  };
  const context = {
    ...contextWith(deps, {}, false, "publish"),
    more: ["3459", "page.json"],
  };
  return pageCommands["page"]?.run(context) ?? Promise.resolve(-1);
}

function htmlPublished(): string | undefined {
  return vi.mocked(publishPage).mock.calls.at(-1)?.[1].html;
}

beforeEach(() => {
  vi.clearAllMocks();
  edited = CREATED;
  vi.mocked(pagePorts).mockReturnValue(PORTS as never);
  vi.mocked(parsePage).mockReturnValue(CONTENT as never);
  vi.mocked(bodyEditedAt).mockImplementation(async () => edited);
  vi.mocked(publishPage).mockResolvedValue({
    state: "published",
    pageUrl: "https://corekraft.github.io/kore/decisions/3459.html",
    commitSha: "abc1234",
    commentUrl: "https://github.com/c#1",
  } as never);
});

describe("publish sends the HTML of the body's last edit, so an edited body changes the page", () => {
  it("carries the body time read for the page's own issue and repository", async () => {
    await publishOnce();
    expect(bodyEditedAt).toHaveBeenCalledWith(
      expect.anything(),
      "corekraft/kore",
      3459,
    );
    expect(renderPage).toHaveBeenCalledWith(CONTENT, "3459", CREATED);
    expect(htmlPublished()).toBe(`page edited=${CREATED}`);
  });

  it("sends different HTML after the body is edited, so publish commits the page again", async () => {
    await publishOnce();
    const before = htmlPublished();

    edited = EDITED;
    await publishOnce();

    expect(htmlPublished()).toBe(`page edited=${EDITED}`);
    expect(htmlPublished()).not.toBe(before);
  });

  it("sends identical HTML when the body is unchanged, so publish writes nothing new", async () => {
    await publishOnce();
    const first = htmlPublished();

    await publishOnce();

    expect(htmlPublished()).toBe(first);
  });
});
