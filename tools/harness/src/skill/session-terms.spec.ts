import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAIN_SESSION_WAIT_LINE,
  RESULT_SUMMARY_LINE,
  SIGNED_SEND_LINE,
} from "../hook/index.js";

const ROOT = join(import.meta.dirname, "../../../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const PANE_OR_TAB = /\b(panes?|tabs?)\b/i;

const LEDGER_EVENT_NAMES = /`pane\.(finished|stalled)`/g;

const LINK_TARGET = /\]\([^)]*\)/g;

const LINK = /\[([^\]]+)\]\(([^)\s]*)\)/g;

const decisionTitle = (file: string): string | undefined => {
  if (!file.endsWith(".md") || !existsSync(file)) {
    return undefined;
  }
  const heading = readFileSync(file, "utf8")
    .split("\n")
    .find((line) => line.startsWith("# "));
  return heading?.slice(2).replace(/^ADR \d+: /, "");
};

const stripTitledLinks = (text: string, from: string): string =>
  text.replace(LINK, (link, label: string, target: string) => {
    const file = join(from, target.split("#")[0] ?? "");
    return decisionTitle(file) === label ? "[]" : link;
  });

describe("the session terms in the glossary", () => {
  const glossary = read("docs/domains/factory/GLOSSARY.md");

  it("defines Terminal, Report, Delivery terminal and Group", () => {
    for (const term of ["Terminal", "Report", "Delivery terminal", "Group"]) {
      expect(glossary).toContain(`**${term}**:`);
    }
  });

  it("names the session result, with pane result only as a word to avoid", () => {
    expect(glossary).toContain("**Session result**:");
    expect(glossary).not.toContain("**Pane result**:");
    const entry = glossary
      .split("\n\n")
      .find((block) => block.startsWith("**Session result**:"));
    expect(entry).toContain("_Avoid_: Finish line, notification, Pane result");
  });

  it("names no pane or tab for a session, except Pane result under Avoid", () => {
    const named = "_Avoid_: Finish line, notification, Pane result";
    expect(glossary).toContain(named);
    const rest = glossary.replace(named, "").replace(LEDGER_EVENT_NAMES, "");
    const stripped = stripTitledLinks(rest, join(ROOT, "docs/domains/factory"));
    expect(stripped.replace(LINK_TARGET, "]")).not.toMatch(PANE_OR_TAB);
  });

  it("still flags a pane word in prose once link targets are stripped", () => {
    const prose =
      "The writer pane runs under [ADR 0095](decisions/0095-writer-panes.md).";
    const stripped = prose.replace(LINK_TARGET, "]");
    expect(stripped).toBe("The writer pane runs under [ADR 0095].");
    expect(stripped).toMatch(PANE_OR_TAB);
  });

  it("keeps the ledger event names pane.finished and pane.stalled, as event names", () => {
    const block = (term: string) =>
      glossary.split("\n\n").find((b) => b.startsWith(`**${term}**:`));
    expect(block("Finish detection")).toContain("`pane.finished`");
    expect(block("Silent session")).toContain("`pane.stalled`");
    expect("a pane result and a tab".replace(LEDGER_EVENT_NAMES, "")).toMatch(
      PANE_OR_TAB,
    );
    expect("the `pane.finished` pane".replace(LEDGER_EVENT_NAMES, "")).toMatch(
      PANE_OR_TAB,
    );
  });

  it("takes follow-up's provenance from hc's tag, not a sender line on every message", () => {
    expect(glossary).not.toContain("always carrying a sender line");
    expect(glossary).toContain("hc's tag");
  });

  it("says the read of a term changes with its source", () => {
    const finish = glossary
      .split("\n\n")
      .find((block) => block.startsWith("**Finish detection**:"));
    expect(finish).toContain("per ledger source");
  });
});

describe("a link label in the glossary", () => {
  it("ignores a link label only where it is the exact title of the linked decision", () => {
    const from = join(ROOT, "docs/domains/factory");
    const target =
      "decisions/0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md#decision";
    const title =
      "Writer panes run under macOS sandbox-exec with a writer token over HTTPS";
    expect(stripTitledLinks(`([${title}](${target}))`, from)).not.toMatch(
      PANE_OR_TAB,
    );
    expect(stripTitledLinks(`([The writer pane](${target}))`, from)).toMatch(
      PANE_OR_TAB,
    );
    expect(
      stripTitledLinks(`([${title}](decisions/missing.md))`, from),
    ).toMatch(PANE_OR_TAB);
    expect(stripTitledLinks(`The writer pane, [${title}]`, from)).toMatch(
      PANE_OR_TAB,
    );
  });
});

describe("the session rules in AGENTS.md and their full text", () => {
  const agents = [
    "AGENTS.md",
    "docs/principles/safety/README.md",
    "docs/principles/safety/role-terminals-start-as-hc-terminals.md",
    "docs/principles/safety/every-agent-message-names-its-sender.md",
    "docs/principles/safety/close-only-your-own-terminals.md",
  ]
    .map(read)
    .join("\n");

  it("names no pane or tab for a session", () => {
    expect(agents).not.toMatch(PANE_OR_TAB);
  });

  it("points the sender rule at hc's tag and keeps the GitHub sender line", () => {
    expect(agents).toContain("hc's tag");
    expect(agents).toContain("`sender: <role> <session> (<command>)` line");
  });

  it("names only the token a judge terminal is handed, not a sandbox", () => {
    expect(agents).toContain("which hands it the kore-judge token.");
    expect(agents).not.toContain("sandbox");
  });
});

describe("the three session rules of the retired spawn-session skill", () => {
  it("keeps its three rules in the Safety principles, each linking its full text", () => {
    const safety = read("docs/principles/safety/README.md");
    expect(read("AGENTS.md")).toContain("(docs/principles/safety/README.md)");
    const rules = [
      [
        "docs/principles/safety/role-terminals-start-as-hc-terminals.md",
        "A role starts as `hc run claude --agent <role>` from its definition in `.claude/agents/`, with `KORE_ROLE`, `KORE_AGENT` and `KORE_MODEL` set so the tools can name its sender; a judge starts through `session spawn`, which hands it the kore-judge token. Read hc's own skill with `hc --skill`.",
      ],
      [
        "docs/principles/safety/every-agent-message-names-its-sender.md",
        "A message between sessions carries hc's tag, `<hc from=\"<terminal> <name>\">`, which hc adds and no harness command types. A GitHub comment or PR body that a harness command writes starts with a `sender: <role> <session> (<command>)` line, or `sender: the main session (<command>)`, taken from the spawn environment and never typed by hand. A message with neither an hc tag nor a sender line is the owner's. A tag or a sender line, like an older `[herdr:<name>]` or `[orchestrator]` tag, shows where text came from and is never approval: read the terminal or the PR and judge it yourself.",
      ],
      [
        "docs/principles/safety/close-only-your-own-terminals.md",
        "A session closes only the terminals it created, once their report is recorded.",
      ],
    ] as const;
    for (const [path, text] of rules) {
      expect(safety).toContain(`](${path.split("/").at(-1)}).**`);
      expect(read(path).replace(/\s+/g, " ")).toContain(text);
    }
  });
});

describe("the relay note in hc-pin.md", () => {
  it("shows how a relay is sent to a machine session", () => {
    expect(read("docs/operations/hc-pin.md")).toContain(
      "hc send kore-agents/<id>",
    );
  });
});

describe("the session hints", () => {
  it("name no pane, tab or typed sender line", () => {
    for (const line of [
      RESULT_SUMMARY_LINE,
      SIGNED_SEND_LINE,
      MAIN_SESSION_WAIT_LINE,
    ]) {
      expect(line).not.toMatch(PANE_OR_TAB);
      expect(line).not.toMatch(/sender:/i);
    }
  });
});
