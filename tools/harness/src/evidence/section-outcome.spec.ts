import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlineCode } from "./output.js";
import { renderSection } from "./section.js";

vi.mock("./no-test.js", () => ({ noTestLine: vi.fn(), noTestOf: vi.fn() }));
vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

vi.mock("./output.js", () => ({
  inlineCode: vi.fn(),
  mermaid: vi.fn(),
  renderOutput: vi.fn(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const RUN = { command: "npm test", code: 0, output: "" };
const OUTCOME = {
  idea: "0004",
  path: "docs/ideas/0004-roll-back-in-order.md",
  result: "confirmed",
  kind: "verification",
  source: "live-run",
  flag: "gateway-rollback-order",
  environment: "kore-vps",
  evidence: "https://github.com/corekraft/kore/issues/2199#issuecomment-1",
  recorded: "2026-11-29",
  summary: "Live phase 4 rollback converged on kore-vps.",
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(inlineCode).mockImplementation((text) => `<code ${text}>`);
});

describe("renderSection shows a live proof's recorded kore-vps outcome with its source", () => {
  it("writes the outcome's fields and summary in the Proof part, in place of the skip", () => {
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      outcome: OUTCOME,
    });
    expect(section).toContain(
      "### Proof\n\nRecorded on idea 0004 (<code docs/ideas/0004-roll-back-in-order.md>), a live proof on kore-vps:\n\n",
    );
    expect(section).toContain("- Source: <code live-run>\n");
    expect(section).toContain("- Environment: <code kore-vps>\n");
    expect(section).toContain("- Flag: <code gateway-rollback-order>\n");
    expect(section).toContain("- Result: <code confirmed>\n");
    expect(section).toContain("- Kind: <code verification>\n");
    expect(section).toContain("- Recorded: <code 2026-11-29>\n");
    expect(section).toContain("Live phase 4 rollback converged on kore-vps.\n");
    expect(section.split("### Proof")[1]).not.toContain("Skipped:");
  });

  it("writes the outcome in place of a brief the Proof part would otherwise name", () => {
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      brief: 2300,
      outcome: OUTCOME,
    });
    expect(section).not.toContain("Brief: #2300");
    expect(section).toContain("a live proof on kore-vps");
  });

  it("writes no flag line for an outcome that names none", () => {
    const { flag: _flag, ...unflagged } = OUTCOME;
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      outcome: unflagged,
    });
    expect(section).not.toContain("- Flag:");
    expect(section).toContain("- Environment: <code kore-vps>\n");
  });
});
