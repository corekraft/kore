import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const judge = readFileSync(
  new URL("../../../../.claude/agents/judge.md", import.meta.url),
  "utf8",
);

const RULES_TITLE = "## The launch brief and the send-backs";

const rules = (() => {
  const start = judge.indexOf(RULES_TITLE);
  expect(start, `judge.md has the section "${RULES_TITLE}"`).toBeGreaterThan(
    -1,
  );
  const next = judge.indexOf("\n## ", start + RULES_TITLE.length);
  return judge.slice(start, next === -1 ? undefined : next);
})();

describe("the judge's launch brief", () => {
  it("holds the pull request, its repository and the reviewer, and nothing else", () => {
    expect(rules).toContain("the pull request number");
    expect(rules).toContain("`--repo <owner/name>`");
    expect(rules).toContain("`--reviewer <login>`");
    expect(rules).toContain("It holds nothing else.");
    expect(rules).toContain(
      "no criteria list, no size rule and no check of your own",
    );
  });
});

describe("the judge's send-back grounds", () => {
  it("sends back only on the grounds this section names", () => {
    expect(rules).toContain(
      "You send a change back only for one of these grounds:",
    );
    expect(rules).toContain("an enforced precheck failure");
    expect(rules).toContain("a diff that does not match its declared pattern");
    expect(rules).toContain("a real secret");
    expect(rules).toContain("a bug that you can name with its file and line");
    expect(rules).toContain("another ground that this file names");
  });

  it("sends a secret or a bug back as other, and the reason names it", () => {
    expect(rules).toContain("`other`");
    expect(rules).toContain("the reason names the secret");
  });

  it("notes body wording, test counts, size, missing red runs and naming in the report, and merges", () => {
    expect(rules).toContain("Everything else is a note.");
    for (const note of [
      "body wording",
      "test counts",
      "size",
      "missing red runs",
      "naming",
    ]) {
      expect(rules).toContain(note);
    }
    expect(rules).toContain("wrong-statement");
  });
});

const PROOF_TITLE = "## The runtime proof and the intent";

const proofStart = judge.indexOf(PROOF_TITLE);
const proofNext =
  proofStart === -1
    ? -1
    : judge.indexOf("\n## ", proofStart + PROOF_TITLE.length);
const proofSection =
  proofStart === -1
    ? ""
    : judge.slice(proofStart, proofNext === -1 ? undefined : proofNext);

const proofFirstLine = proofSection
  .split("\n")
  .slice(1)
  .find((line) => line.trim() !== "");

describe("the judge's runtime proof and intent check", () => {
  it("sits before the references section", () => {
    expect(
      proofStart,
      `judge.md has the section "${PROOF_TITLE}"`,
    ).toBeGreaterThan(-1);
    expect(proofStart).toBeLessThan(judge.indexOf("\n## References"));
  });

  it("starts with the runtime-proof-checks flag, which it reads as true", () => {
    expect(proofFirstLine).toContain("runtime-proof-checks");
    expect(proofFirstLine).toContain("`true`");
    expect(proofFirstLine).toContain("skip this section");
  });

  it("sends back a proof that does not show the intent as intent-mismatch", () => {
    expect(proofSection).toContain("`intent-mismatch`");
  });

  it("asks the product envoy when the intent is not clear", () => {
    expect(proofSection).toContain("product envoy");
  });
});

describe("the judge's send-back count", () => {
  it("puts every fault in one send-back", () => {
    expect(rules).toContain("Put every fault in one send-back.");
  });

  it("does not raise a point on code an earlier judge read, unless it is a bug or a secret", () => {
    expect(rules).toContain(
      "Code that is in the diff at an earlier send-back's head counts as read.",
    );
    expect(rules).toContain("unless it is a bug or a secret");
  });

  it("stops after a second send-back on the same pull request and reports both reasons", () => {
    expect(rules).toContain(
      "After a second send-back on the same pull request, stop.",
    );
    expect(rules).toContain("Do not send back a third time.");
    expect(rules).toContain("report both send-back reasons");
  });
});
