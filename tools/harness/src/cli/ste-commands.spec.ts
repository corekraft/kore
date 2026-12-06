import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkSte, type SteFinding } from "../ste/index.js";
import { fakeContext } from "./command-support.js";
import { steCommands } from "./ste-commands.js";

vi.mock("../ste/index.js");

const FINDING: SteFinding = {
  line: 3,
  rule: "passive-voice",
  message: '"was merged" is passive; ASD-STE100 asks for the active voice.',
  excerpt: "The change was merged.",
};

function setup({
  operand,
  json = false,
  stdin = "stdin text",
  files = {},
}: {
  operand?: string;
  json?: boolean;
  stdin?: string;
  files?: Record<string, string>;
} = {}) {
  const made = fakeContext({ json, operand });
  made.deps.cwd = "/repo/docs";
  made.deps.stdin = () => Promise.resolve(stdin);
  made.deps.fs = {
    ...made.deps.fs,
    exists: vi.fn((path: string) => Promise.resolve(path in files)),
    isDirectory: vi.fn(() => Promise.resolve(false)),
    readFile: vi.fn((path: string) => Promise.resolve(files[path] ?? "")),
  };
  return made;
}

const check = steCommands["check"]!;

beforeEach(() => {
  vi.mocked(checkSte).mockReturnValue([]);
});

describe("harness ste check", () => {
  it("checks stdin when no file is named and exits 0 when it is clean", async () => {
    const made = setup();

    expect(await check.run(made.context)).toBe(0);
    expect(checkSte).toHaveBeenCalledWith("stdin text");
    expect(made.out()).toContain("stdin passes ASD-STE100");
  });

  it("checks the named file, resolved from the working directory", async () => {
    const made = setup({
      operand: "plan.md",
      files: { "/repo/docs/plan.md": "plan text" },
    });

    expect(await check.run(made.context)).toBe(0);
    expect(checkSte).toHaveBeenCalledWith("plan text");
    expect(made.out()).toContain("plan.md passes ASD-STE100");
  });

  it("lists each finding with its line and rule, and exits 1", async () => {
    vi.mocked(checkSte).mockReturnValue([FINDING]);
    const made = setup({
      operand: "plan.md",
      files: { "/repo/docs/plan.md": "plan text" },
    });

    expect(await check.run(made.context)).toBe(1);
    expect(made.out()).toContain(
      `plan.md:3: passive-voice: ${FINDING.message}`,
    );
    expect(made.out()).toContain(FINDING.excerpt);
    expect(made.out()).toContain("1 ASD-STE100 finding");
  });

  it("prints the findings as one JSON object with --json", async () => {
    vi.mocked(checkSte).mockReturnValue([FINDING]);
    const made = setup({ json: true });

    expect(await check.run(made.context)).toBe(1);
    expect(JSON.parse(made.out())).toEqual({
      source: "stdin",
      findings: [FINDING],
    });
  });

  it("refuses a missing file with a usage error and checks nothing", async () => {
    const made = setup({ operand: "gone.md" });

    expect(await check.run(made.context)).toBe(2);
    expect(made.err()).toContain("/repo/docs/gone.md");
    expect(checkSte).not.toHaveBeenCalled();
  });

  it("refuses empty input and checks nothing", async () => {
    const made = setup({ stdin: "  \n" });

    expect(await check.run(made.context)).toBe(2);
    expect(made.err()).toContain("no text");
    expect(checkSte).not.toHaveBeenCalled();
  });
});
