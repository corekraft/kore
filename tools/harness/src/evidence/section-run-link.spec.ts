import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlineCode, mermaid, renderOutput } from "./output.js";
import { actionsRunOf } from "./run-facts.js";
import { renderSection, runSectionOf } from "./section.js";

vi.mock("./no-test.js", () => ({ noTestLine: vi.fn(), noTestOf: vi.fn() }));
vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));
vi.mock("./output.js", () => ({
  inlineCode: vi.fn(),
  mermaid: vi.fn(),
  renderOutput: vi.fn(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const RUN_URL = "https://github.com/corekraft/kore/actions/runs/4242";
const RUN = { command: "npm test", code: 0, output: "ok\n" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(inlineCode).mockImplementation((text) => `<code ${text}>`);
  vi.mocked(renderOutput).mockImplementation((output) => `<output ${output}>`);
  vi.mocked(mermaid).mockImplementation((text) => `<mermaid ${text}>`);
});

describe("renderSection names the run link, main start and checked-out head", () => {
  it("writes the run line when the run has a link and started from main", () => {
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      runLink: RUN_URL,
      startedFromMain: true,
    });
    expect(section).toContain(
      `Run ${RUN_URL}, started from main. The run checks out head <code ${HEAD}>.`,
    );
  });

  it("leaves out the main start words when the run did not start from main, and keeps the link and head", () => {
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      runLink: RUN_URL,
      startedFromMain: false,
    });
    expect(section).toContain(
      `Run ${RUN_URL}. The run checks out head <code ${HEAD}>.`,
    );
    expect(section).not.toContain("started from main");
  });

  it("leaves out the main start words when the run does not state that it started from main", () => {
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      runLink: RUN_URL,
    });
    expect(section).toContain(
      `Run ${RUN_URL}. The run checks out head <code ${HEAD}>.`,
    );
    expect(section).not.toContain("started from main");
  });

  it("keeps the local Evidence text unchanged when the run has no link", () => {
    const section = renderSection({ head: HEAD, runs: [RUN] });
    expect(section).not.toContain("The run checks out head");
  });
});

describe("runSectionOf reads the run fields from the environment", () => {
  const ENV = { GITHUB_RUN_ID: "4242" };

  it("hands the run link and main start when the environment names a run", () => {
    vi.mocked(actionsRunOf).mockReturnValue({
      link: RUN_URL,
      startedFromMain: true,
    });
    expect(runSectionOf(ENV)).toEqual({
      runLink: RUN_URL,
      startedFromMain: true,
    });
    expect(actionsRunOf).toHaveBeenCalledWith(ENV);
  });

  it("hands no run fields when the environment names no run", () => {
    vi.mocked(actionsRunOf).mockReturnValue(undefined);
    expect(runSectionOf(ENV)).toEqual({});
  });
});
