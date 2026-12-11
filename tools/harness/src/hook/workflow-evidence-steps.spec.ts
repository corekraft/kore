import { describe, expect, it } from "vitest";
import { evidenceWorkflowProblems } from "./workflow-evidence-steps.js";

const SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1";

const GOOD = `name: evidence
jobs:
  evidence:
    if: github.ref == 'refs/heads/main'
    environment: evidence
    env:
      PR: \${{ inputs.pr }}
      EVIDENCE_ARGS: \${{ inputs.args }}
    steps:
      - uses: actions/checkout@${SHA}
        with:
          persist-credentials: false
          fetch-depth: 0
      - name: Read the pull request, and refuse a head from a fork
        run: |
          gh pr view "$PR" --json isCrossRepository
      - uses: jdx/mise-action@${SHA}
      - name: Build harness bundle from main
        run: mise run harness-build
      - name: Fetch the pull request head
        run: git fetch --no-tags origin "refs/pull/\${PR}/head"
      - name: Write the evidence
        run: node skills/bin/harness.mjs pr evidence "$PR" --args-json "$EVIDENCE_ARGS"
`;

const without = (text: string) => GOOD.replace(text, "");

describe("evidenceWorkflowProblems: the workflow as it should be", () => {
  it("finds nothing wrong with a workflow that checks out main first, refuses a fork before it fetches, and passes inputs through env", () => {
    expect(evidenceWorkflowProblems(GOOD)).toEqual([]);
  });
});

describe("evidenceWorkflowProblems: main is checked out before any code of a pull request", () => {
  it("refuses a first step that is not the checkout", () => {
    const text = GOOD.replace(
      `      - uses: actions/checkout@${SHA}
        with:
          persist-credentials: false
          fetch-depth: 0
`,
      "",
    ).replace(
      "      - uses: jdx/mise-action",
      `      - uses: actions/checkout@${SHA}
        with:
          persist-credentials: false
      - uses: jdx/mise-action`,
    );
    expect(evidenceWorkflowProblems(text)).toEqual([
      "evidence.yml: the first step must be actions/checkout, so main is checked out before any code of a pull request runs; put it first",
    ]);
  });

  it("refuses a checkout of another ref", () => {
    const text = GOOD.replace(
      "          fetch-depth: 0",
      "          fetch-depth: 0\n          ref: refs/pull/1/head",
    );
    expect(evidenceWorkflowProblems(text)).toEqual([
      "evidence.yml: the checkout must set persist-credentials: false and name no ref, so it holds main only and no token; fix it",
    ]);
  });

  it("refuses a checkout that keeps the credentials", () => {
    expect(
      evidenceWorkflowProblems(
        GOOD.replace("persist-credentials: false", "persist-credentials: true"),
      ),
    ).toEqual([
      "evidence.yml: the checkout must set persist-credentials: false and name no ref, so it holds main only and no token; fix it",
    ]);
  });

  it("refuses an action that is not pinned to a full commit", () => {
    expect(
      evidenceWorkflowProblems(
        GOOD.replace(`mise-action@${SHA}`, "mise-action@v2"),
      ),
    ).toEqual([
      "evidence.yml: a step uses jdx/mise-action@v2, which is not pinned to a full commit; pin it to the 40-character commit",
    ]);
  });

  it("refuses a build of the harness after the fetch of the pull request head", () => {
    const build =
      "      - name: Build harness bundle from main\n        run: mise run harness-build\n";
    const text = without(build).replace(
      "      - name: Write the evidence",
      `${build}      - name: Write the evidence`,
    );
    expect(evidenceWorkflowProblems(text)).toEqual([
      "evidence.yml: the harness must be built from main before the head of the pull request is fetched, so no code of the pull request is in the build; move the build before the fetch",
    ]);
  });
});

describe("evidenceWorkflowProblems: a head in a fork is refused first", () => {
  it("refuses a workflow that never reads whether the head is in a fork", () => {
    expect(
      evidenceWorkflowProblems(
        GOOD.replace("isCrossRepository", "headRefName"),
      ),
    ).toEqual([
      "evidence.yml: no step reads isCrossRepository before the head of the pull request is fetched, so a head in a fork is not refused; add that step before the fetch",
    ]);
  });

  it("refuses a fork check that comes after the fetch", () => {
    const check = `      - name: Read the pull request, and refuse a head from a fork
        run: |
          gh pr view "$PR" --json isCrossRepository
`;
    const text = without(check).replace(
      "      - name: Write the evidence",
      `${check}      - name: Write the evidence`,
    );
    expect(evidenceWorkflowProblems(text)).toEqual([
      "evidence.yml: no step reads isCrossRepository before the head of the pull request is fetched, so a head in a fork is not refused; add that step before the fetch",
    ]);
  });
});

describe("evidenceWorkflowProblems: inputs reach the shell only through env", () => {
  it("refuses an expression inside a multi-line run, naming the step", () => {
    const text = GOOD.replace(
      'gh pr view "$PR"',
      'gh pr view "${{ inputs.pr }}"',
    );
    expect(evidenceWorkflowProblems(text)).toEqual([
      'evidence.yml: the step "Read the pull request, and refuse a head from a fork" puts an expression inside run:, which lets an input become shell text; pass it through env: and read the variable',
    ]);
  });

  it("refuses an expression inside a one-line run", () => {
    const text = GOOD.replace(
      '--args-json "$EVIDENCE_ARGS"',
      '--args-json "${{ inputs.args }}"',
    );
    expect(evidenceWorkflowProblems(text)).toEqual([
      'evidence.yml: the step "Write the evidence" puts an expression inside run:, which lets an input become shell text; pass it through env: and read the variable',
    ]);
  });

  it("allows an expression in env, where the shell never reads it as text", () => {
    expect(evidenceWorkflowProblems(GOOD)).toEqual([]);
  });
});
