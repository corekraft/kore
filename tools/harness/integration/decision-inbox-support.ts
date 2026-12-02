import {
  briefDigest,
  renderBrief,
  renderVerdict,
  type Verdict,
  type Writer,
} from "../src/decision/index.js";
import type { Sender } from "../src/sender/index.js";

export const RESERVED = ["product-scope", "architecture"];
export const CATEGORY_HEADING = "### Declared category";

const ALL_TESTS = [true, true, true, true] as const;

type Tests = readonly [boolean, boolean, boolean, boolean];

export interface Form {
  readonly question: string;
  readonly category: string;
  readonly options: readonly string[];
  readonly evidence: readonly string[];
  readonly recommendation: string;
  readonly tests: Tests;
  readonly reversibility: string;
  readonly unblocks: string;
  readonly onSilence: string;
}

const TEST_LABELS = [
  "Behind an off flag, or changes no behaviour",
  "git revert undoes it completely",
  "No external effect: nothing bought, published, emailed or issued as a credential",
  "Destroys nothing and supersedes no accepted ADR",
];

function formBody(form: Form): string {
  const boxes = TEST_LABELS.map(
    (label, index) => `- [${form.tests[index] ? "x" : " "}] ${label}`,
  );
  return [
    "### Question",
    form.question,
    "",
    CATEGORY_HEADING,
    form.category,
    "",
    "### Options",
    ...form.options.map((option) => `- ${option}`),
    "",
    "### Evidence links",
    ...form.evidence.map((link) => `- ${link}`),
    "",
    "### Recommendation",
    form.recommendation,
    "",
    "### Two-way-door tests",
    ...boxes,
    "",
    "### What was tried to make it reversible",
    form.reversibility,
    "",
    "### Unblocks",
    form.unblocks,
    "",
    "### Recommended default and its date, or none",
    form.onSilence,
  ].join("\n");
}

function briefOf(author: string, form: Form): string {
  const sender: Sender = {
    command: "decision brief",
    session: { role: "decider", name: author },
  };
  const writer: Writer = {
    role: "decider",
    session: author,
    model: "claude-sonnet-5-5",
  };
  return renderBrief(sender, writer, formBody(form));
}

function verdictOn(
  brief: string,
  issue: number,
  challenger: string,
  door: "two-way" | "one-way",
  outsideProduct: boolean,
): string {
  const sender: Sender = {
    command: "decision verdict",
    session: { role: "challenger", name: challenger },
  };
  const writer: Writer = {
    role: "challenger",
    session: challenger,
    model: "claude-sonnet-5-5",
  };
  const common = {
    brief: issue,
    counterArgument: "The flag still ships the dead path.",
    escalates: false,
    outsideProduct,
    digest: briefDigest(brief),
  };
  const verdict: Verdict =
    door === "two-way"
      ? {
          ...common,
          door,
          tests: {
            flagOrNoChange: true,
            revertable: true,
            noExternalEffect: true,
            destroysNothing: true,
          },
        }
      : { ...common, door };
  return renderVerdict(sender, writer, verdict);
}

export const B901 = briefOf("decide-901", {
  question: "Keep the export path behind a flag?",
  category: "Product scope",
  options: ["Keep it behind the flag", "Remove it"],
  evidence: ["#2246"],
  recommendation: "Keep it behind the flag.",
  tests: ALL_TESTS,
  reversibility: "A flag, off by default.",
  unblocks: "#910",
  onSilence: "Keep it behind the flag, 2026-12-05",
});

export const B902 = briefOf("decide-902", {
  question: "Accept the ADR as written?",
  category: "ADR refinement (the accepted ADR stands)",
  options: ["Accept it as written"],
  evidence: ["#2253"],
  recommendation: "Accept it.",
  tests: ALL_TESTS,
  reversibility: "Nothing changes, so nothing to undo.",
  unblocks: "none",
  onSilence: "Accept the ADR as written, 2026-12-01",
});

export const B903 = briefOf("decide-903", {
  question: "Which store holds the backups?",
  category: "Architecture (a new dependency or external service)",
  options: ["Object storage", "The local disk"],
  evidence: ["#2248"],
  recommendation: "Object storage.",
  tests: [true, false, true, true],
  reversibility: "None tried, because a new service cannot be flagged off.",
  unblocks: "#920 and #921",
  onSilence: "none",
});

export const B904 = briefOf("decide-904", {
  question: "Retire the old export path?",
  category: "Product scope",
  options: ["Retire it", "Keep it"],
  evidence: ["#2249"],
  recommendation: "Retire it.",
  tests: [true, true, true, false],
  reversibility: "None tried, because retiring deletes the path.",
  unblocks: "#923",
  onSilence: "none",
});

export const B905 = briefOf("decide-905", {
  question: "Move the queue to graph?",
  category: "Product scope",
  options: ["Move it", "Leave it"],
  evidence: ["#2246"],
  recommendation: "Move it.",
  tests: ALL_TESTS,
  reversibility: "A flag, off by default.",
  unblocks: "#924, #925 and #926",
  onSilence: "Move the queue to graph, 2026-12-03",
});

export const B906 = briefOf("decide-906", {
  question: "Who owns the mirror?",
  category: "Product scope",
  options: ["The harness", "The owner"],
  evidence: ["#2250"],
  recommendation: "The harness.",
  tests: ALL_TESTS,
  reversibility: "A flag, off by default.",
  unblocks: "#930",
  onSilence: "Keep the mirror as it is",
});

export const B929 = briefOf("decide-929", {
  question: "Was this settled already?",
  category: "Product scope",
  options: ["Yes"],
  evidence: ["#2251"],
  recommendation: "Yes.",
  tests: ALL_TESTS,
  reversibility: "A flag, off by default.",
  unblocks: "none",
  onSilence: "Yes, 2026-12-01",
});

export const VERDICTS: readonly string[] = [
  verdictOn(B901, 901, "challenge-901-in", "two-way", false),
  verdictOn(B901, 901, "challenge-901-out", "two-way", true),
  verdictOn(B902, 902, "challenge-902-in", "two-way", false),
  verdictOn(B902, 902, "challenge-902-out", "two-way", true),
  verdictOn(B905, 905, "challenge-905-in", "one-way", false),
  verdictOn(B905, 905, "challenge-905-out", "two-way", true),
];
