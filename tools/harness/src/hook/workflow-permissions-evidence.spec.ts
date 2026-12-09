import { describe, expect, it } from "vitest";
import { permissionProblems } from "./workflow-permissions.js";

const MAIN_GATE = "github.ref == 'refs/heads/main'";

const evidence = (
  over: {
    name?: string;
    on?: string;
    gate?: string | null;
    permissions?: string;
  } = {},
) => `name: evidence
on:
${over.on ?? "  workflow_dispatch:"}
permissions:
  contents: read
jobs:
  ${over.name ?? "evidence"}:
${over.gate === null ? "" : `    if: ${over.gate ?? MAIN_GATE}\n`}    runs-on: ubuntu-latest
    permissions:
${over.permissions ?? "      contents: read\n      pull-requests: write\n      statuses: write"}
    steps:
      - run: echo evidence
`;

const asEvidence = (text: string) =>
  permissionProblems({ "evidence.yml": text });

describe("permissionProblems: which job holds the evidence write scopes", () => {
  it("accepts the evidence job with exactly its three scopes, on a main workflow_dispatch run", () => {
    expect(asEvidence(evidence())).toEqual([]);
  });

  it("refuses the same scopes on any other job name in evidence.yml", () => {
    expect(asEvidence(evidence({ name: "build" }))).toEqual([
      "evidence.yml: job build requests pull-requests: write; only release.yaml may write, so drop it",
      "evidence.yml: job build requests statuses: write; only release.yaml may write, so drop it",
    ]);
  });

  it("refuses the evidence job name in any other workflow file", () => {
    expect(permissionProblems({ "check.yml": evidence() })).toEqual([
      "check.yml: job evidence requests pull-requests: write; only release.yaml may write, so drop it",
      "check.yml: job evidence requests statuses: write; only release.yaml may write, so drop it",
    ]);
  });
});

describe("permissionProblems: the exact scopes, gate and trigger of the evidence job", () => {
  it("refuses an extra write scope on the evidence job, naming what it asked for", () => {
    const permissions =
      "      contents: read\n      pull-requests: write\n      statuses: write\n      issues: write";
    expect(asEvidence(evidence({ permissions }))).toEqual([
      "evidence.yml: job evidence requests contents: read, pull-requests: write, statuses: write, issues: write; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
    ]);
  });

  it("refuses a missing scope on the evidence job", () => {
    const permissions = "      contents: read\n      statuses: write";
    expect(asEvidence(evidence({ permissions }))).toEqual([
      "evidence.yml: job evidence requests contents: read, statuses: write; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
    ]);
  });

  it("refuses the evidence job without the main gate", () => {
    expect(asEvidence(evidence({ gate: null }))).toEqual([
      `evidence.yml: job evidence must run only on a main run, so a branch cannot change the workflow it runs; add \`if: ${MAIN_GATE}\``,
    ]);
  });

  it("refuses a gate that ORs in another ref", () => {
    expect(
      asEvidence(
        evidence({ gate: `${MAIN_GATE} || github.ref_type == 'tag'` }),
      ),
    ).toEqual([
      `evidence.yml: job evidence must run only on a main run, so a branch cannot change the workflow it runs; add \`if: ${MAIN_GATE}\``,
    ]);
  });

  it("refuses a pull_request trigger beside workflow_dispatch", () => {
    expect(
      asEvidence(evidence({ on: "  workflow_dispatch:\n  pull_request:" })),
    ).toEqual([
      "evidence.yml: job evidence may write only when workflow_dispatch is the sole trigger, but evidence.yml runs on workflow_dispatch, pull_request; keep only `on: workflow_dispatch`",
    ]);
  });

  it("refuses write-all on the evidence job", () => {
    expect(
      asEvidence(
        evidence().replace(
          "    permissions:\n      contents: read\n      pull-requests: write\n      statuses: write",
          "    permissions: write-all",
        ),
      ),
    ).toEqual([
      "evidence.yml: job evidence requests write-all; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
    ]);
  });
});
