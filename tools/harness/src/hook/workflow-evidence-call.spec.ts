import { beforeEach, describe, expect, it, vi } from "vitest";
import { readonly } from "./workflow-permissions-support.js";
import { evidenceWorkflowProblems } from "./workflow-evidence-steps.js";
import { permissionProblems } from "./workflow-permissions.js";

vi.mock("./workflow-evidence-steps.js", () => ({
  evidenceWorkflowProblems: vi.fn(),
}));
vi.mock("./workflow-permissions-evidence.js", () => ({
  evidenceJobProblems: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(evidenceWorkflowProblems).mockReset();
});

describe("permissionProblems: the step checks of evidence.yml", () => {
  it("reports what the step checks find in evidence.yml", () => {
    vi.mocked(evidenceWorkflowProblems).mockReturnValue([
      "evidence.yml: its own finding",
    ]);

    expect(permissionProblems(readonly("evidence.yml"))).toEqual([
      "evidence.yml: its own finding",
    ]);
    expect(evidenceWorkflowProblems).toHaveBeenCalledWith(
      expect.stringContaining("runs-on: ubuntu-latest"),
    );
  });

  it("runs the step checks on no other workflow file", () => {
    permissionProblems(readonly("check.yml"));

    expect(evidenceWorkflowProblems).not.toHaveBeenCalled();
  });
});
