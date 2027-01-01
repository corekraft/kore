import { describe, expect, it } from "vitest";
import {
  CI_ID_TOKEN,
  PARSE_SAMPLE,
  SIGNERS,
  readonly,
} from "./workflow-permissions-support.js";
import { parseWorkflow, permissionProblems } from "./workflow-permissions.js";

const TOP_BAD =
  "ci.yml: top-level permissions must be present and read-only; add `permissions: {}` or `contents: read`";

describe("parseWorkflow", () => {
  it("reads the workflow YAML, dropping comments and keeping nested maps and lists", () => {
    const text = PARSE_SAMPLE;
    expect(parseWorkflow(text)).toEqual({
      workflow: {
        name: "x",
        on: { push: { branches: ["main"] } },
        permissions: {},
        jobs: {
          build: { run: "echo hi\n", steps: [{ run: "echo" }] },
        },
      },
      errors: [],
      warnings: [],
    });
  });

  it("returns a parse fault when the YAML resolves an unknown anchor", () => {
    expect(parseWorkflow("permissions: *x\n")).toEqual({
      workflow: {},
      errors: [
        {
          line: 1,
          message:
            "Unresolved alias (the anchor must be set before the alias): x",
        },
      ],
      warnings: [],
    });
  });

  it("puts the document errors and warnings into the result with their line", () => {
    const text = `name: !foo x
permissions: {}
permissions: {}
`;
    expect(parseWorkflow(text)).toEqual({
      workflow: { name: "x", permissions: {} },
      errors: [{ line: 3, message: "Map keys must be unique" }],
      warnings: [{ line: 1, message: "Unresolved tag: !foo" }],
    });
  });
});

describe("permissionProblems: parse faults", () => {
  const CI = `name: x
on:
  pull_request:
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - run: echo hi
`;

  it("refuses a duplicate permissions key whose second value gives write, naming the file and line and judging nothing else", () => {
    const text = CI.replace(
      "permissions:\n  contents: read\njobs:",
      "permissions:\n  contents: read\npermissions:\n  contents: write\njobs:",
    ).replace("      contents: read", "      id-token: write");
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 6: workflow YAML parse error: Map keys must be unique; fix the YAML so the whole workflow reads",
    ]);
  });

  it("refuses bad indentation, naming the file and line and judging nothing else", () => {
    const text = `${CI}      bad: indent\n`;
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 13: workflow YAML parse error: All mapping items must start at the same column; fix the YAML so the whole workflow reads",
    ]);
  });

  it("refuses an explicit tag the parser cannot resolve, naming the file, the line and the fix", () => {
    const text = CI.replace(
      "permissions:\n  contents: read",
      "permissions: !foo {}",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 4: explicit YAML tag !foo; write it without the tag",
    ]);
  });

  it("refuses a parser warning that carries no tag, naming the file, the line and the warning text", () => {
    const text = CI.replace(
      "permissions:\n  contents: read",
      "permissions: &top: {}",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 4: workflow YAML warning: Anchor ending in : is ambiguous; fix the YAML so the whole workflow reads",
    ]);
  });

  it("refuses an unknown anchor as a parse fault that names the file and the next step", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "permissions:\n  contents: read",
      "permissions: *x",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 1: workflow YAML parse error: Unresolved alias (the anchor must be set before the alias): x; fix the YAML so the whole workflow reads",
    ]);
  });

  it("refuses too many aliases as a parse fault that names the file and the next step", () => {
    const aliases = Array.from(
      { length: 110 },
      (_, index) => `alias${index}: *a`,
    ).join("\n");
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "name: x",
      `name: &a x\n${aliases}`,
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 1: workflow YAML parse error: Excessive alias count indicates a resource exhaustion attack; fix the YAML so the whole workflow reads",
    ]);
  });
});

describe("permissionProblems: YAML merge keys", () => {
  it("refuses a job that holds the merge key << with permissions and if", () => {
    const text = `name: x
on:
  pull_request:
permissions: {}
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    <<:
      permissions:
        contents: write
      if: github.event_name == 'pull_request'
    steps:
      - run: echo hi
`;
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: job build uses the YAML merge key `<<`; write the job's keys out in full under the job and drop the merge key",
    ]);
  });

  it("refuses the merge key << in the top-level permissions map", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "permissions:\n  contents: read",
      "permissions: {<<: {contents: write}}",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: the YAML merge key `<<` appears under permissions; write the keys out in full under permissions and drop the merge key",
    ]);
  });

  it("refuses the merge key << under on", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "on:\n  pull_request:",
      "on:\n  <<:\n    pull_request: null",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: the YAML merge key `<<` appears under on; write the keys out in full under on and drop the merge key",
    ]);
  });

  it("refuses the merge key << under jobs", () => {
    const text = `name: x
on:
  pull_request:
permissions: {}
jobs: {<<: {build: {runs-on: ubuntu-latest}}}
`;
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: the YAML merge key `<<` appears under jobs; write the keys out in full under jobs and drop the merge key",
    ]);
  });
});

describe("permissionProblems: quoted and anchored permissions", () => {
  it("refuses a quoted write scope on a job", () => {
    const text = CI_ID_TOKEN.replace(
      "      id-token: write",
      '      id-token: "write"',
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      `ci.yml: job build requests id-token: write; ${SIGNERS}`,
    ]);
  });

  it("refuses an anchored write scope on a job", () => {
    const text = CI_ID_TOKEN.replace(
      "      id-token: write",
      "      id-token: &w write",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      `ci.yml: job build requests id-token: write; ${SIGNERS}`,
    ]);
  });

  it("refuses a quoted top-level write scope", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "  contents: read",
      '  contents: "write"',
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([TOP_BAD]);
  });

  it("refuses an anchored top-level write scope", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "  contents: read",
      "  contents: &w write",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([TOP_BAD]);
  });

  it("refuses a write on a job inside an anchored jobs map", () => {
    const text = CI_ID_TOKEN.replace(
      "jobs:\n  build:",
      "jobs: &jobs\n  build:",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      `ci.yml: job build requests id-token: write; ${SIGNERS}`,
    ]);
  });
});

describe("permissionProblems: permissions written as a non-map scalar or a list", () => {
  it("refuses a permissions list on a job as missing explicit permissions, never as [object Object]", () => {
    const text = CI_ID_TOKEN.replace(
      "    permissions:\n      id-token: write",
      "    permissions:\n      - id-token: write",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: job build needs explicit permissions; add `permissions: {}` or the read scopes it uses",
    ]);
  });

  it("names a scalar permissions value by its text", () => {
    const text = CI_ID_TOKEN.replace(
      "    permissions:\n      id-token: write",
      "    permissions: 123",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: job build requests 123: write; only release.yaml may write, so drop it",
    ]);
  });
});

describe("permissionProblems: permission levels other than read or none count as write", () => {
  const level = (value: string) =>
    CI_ID_TOKEN.replace("      id-token: write", `      id-token: ${value}`);

  it.each([
    ["a capitalised Write", "Write"],
    ["an empty value", ""],
    ["a list", "[write]"],
    ["an expression", "${{ inputs.level }}"],
  ])("refuses %s level as a write", (_case, value) => {
    expect(permissionProblems({ "ci.yml": level(value) })).toEqual([
      `ci.yml: job build requests id-token: write; ${SIGNERS}`,
    ]);
  });

  it.each(["read", "none"])("keeps the %s level read-only", (value) => {
    expect(permissionProblems({ "ci.yml": level(value) })).toEqual([]);
  });

  it("refuses a capitalised Write level at the top level", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "  contents: read",
      "  contents: Write",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([TOP_BAD]);
  });
});
