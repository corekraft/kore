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

  it("refuses a warning, naming the file and line and judging nothing else", () => {
    const text = CI.replace(
      "permissions:\n  contents: read",
      "permissions: !foo {}",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 4: workflow YAML warning: Unresolved tag: !foo; fix the YAML so the whole workflow reads",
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
