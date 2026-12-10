import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const judgeStep2 = () =>
  readFileSync(
    new URL("../../../../.claude/agents/judge.md", import.meta.url),
    "utf8",
  );

const includesSentence = (sentence: string) =>
  expect(judgeStep2().includes(sentence)).toBe(true);

const SEND_BACK =
  "No pattern, or a diff that does not match it, is a send-back.";
const RUNTIME_PATTERN =
  "A change to runtime behaviour needs a safety pattern that holds, in a cluster or not; passing tests, or a review promised after the merge, is not one (`none` follows its own rule below).";
const NO_RUNTIME_PATTERN =
  "A change with no runtime behaviour, such as prose that nothing reads as input, is `not applicable, safe to deploy`: say so in your report in those words and ask for no flag; the declared line is still required.";
const FEATURE_FLAGGED =
  "A change that adds no overlay line and runs its new behaviour behind a declared flag, one that is `false` in every overlay that declares it, is `feature-flagged`, not `dark-launched`, which means a flag on only in `local`.";
const GUARDED_PATHS =
  "Accept it only when every live path to the new code branches on the flag and the path with the flag off behaves as before, and name each guarded entry point in your report.";
const DEPLOY_NOT_RELEASE =
  "Merging deploys the code; the flag holds the release, and this verdict turns no flag on.";
const REPORT_DEPLOY =
  "In your report on such a change, state that merging deploys the code and releases nothing in any environment where the flag stays off.";
const NEXT_SENTENCE = "On developer tooling, a new refusal does not contradict";

describe("the judge definition says when a flag-off change is feature-flagged", () => {
  it("places the six sentences in step 2 in the order the ruling gives, after the send-back sentence", () => {
    includesSentence(
      [
        SEND_BACK,
        RUNTIME_PATTERN,
        NO_RUNTIME_PATTERN,
        FEATURE_FLAGGED,
        GUARDED_PATHS,
        DEPLOY_NOT_RELEASE,
        REPORT_DEPLOY,
        NEXT_SENTENCE,
      ].join(" "),
    );
  });

  it("lets a change with no runtime behaviour through as not applicable, with no flag", () => {
    includesSentence(NO_RUNTIME_PATTERN);
  });

  it("requires a safety pattern that holds for runtime behaviour, in a cluster or not", () => {
    includesSentence(RUNTIME_PATTERN);
  });

  it("calls a change behind a declared off flag feature-flagged, not dark-launched", () => {
    includesSentence(FEATURE_FLAGGED);
  });

  it("accepts a feature-flagged change only when every live path branches on the flag and the off path is unchanged", () => {
    includesSentence(GUARDED_PATHS);
  });

  it("says that merging deploys the code and the verdict turns no flag on", () => {
    includesSentence(DEPLOY_NOT_RELEASE);
  });

  it("has the report say that merging deploys the code and releases nothing where the flag stays off", () => {
    includesSentence(REPORT_DEPLOY);
  });
});
