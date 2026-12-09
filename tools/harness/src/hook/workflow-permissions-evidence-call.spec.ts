import { describe, expect, it, vi } from "vitest";
import { DOCS_WRITE_ALL, readonly } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const evidenceCheck = vi.hoisted(() => vi.fn());

vi.mock("./workflow-evidence-steps.js", () => ({
  evidenceWorkflowProblems: vi.fn(() => []),
}));
vi.mock("./workflow-permissions-evidence.js", () => ({
  evidenceJobProblems: evidenceCheck,
}));

describe("permissionProblems: the evidence job check", () => {
  it("reports what the evidence job check finds in place of the ordinary write refusal", () => {
    evidenceCheck.mockReturnValueOnce(["evidence.yml: its own finding"]);

    expect(permissionProblems(readonly("evidence.yml"))).toEqual([
      "evidence.yml: its own finding",
    ]);
    expect(evidenceCheck).toHaveBeenCalledWith(
      "evidence.yml",
      "build",
      expect.objectContaining({ "runs-on": "ubuntu-latest" }),
      ["pull_request"],
    );
  });

  it("keeps the ordinary refusal for a job the evidence check leaves alone", () => {
    evidenceCheck.mockReturnValueOnce(undefined);

    expect(permissionProblems({ "docs.yml": DOCS_WRITE_ALL })).toEqual([
      "docs.yml: top-level permissions must be present and read-only; add `permissions: {}` or `contents: read`",
      "docs.yml: job a requests contents: write; only release.yaml may write, so drop it",
    ]);
  });
});
