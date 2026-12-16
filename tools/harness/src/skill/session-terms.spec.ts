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

describe("the session rules in the factory charter", () => {
  const invariant = (title: string): string | undefined =>
    read("docs/domains/factory/CHARTER.md")
      .split(/\n(?=- |\n)/)
      .find((block) => block.startsWith(`- **${title}**`))
      ?.replace(/\s+/g, " ");

  it("starts a role through session spawn", () => {
    expect(
      invariant("A role starts as an agent session from its definition."),
    ).toContain("A role starts through `session spawn`");
  });

  it("names hc's tag and the GitHub sender line as the sender of a message", () => {
    const sender = invariant("Every agent message names its sender.");
    expect(sender).toContain("hc's tag");
    expect(sender).toContain("`sender: <role> <session> (<command>)` line");
  });

  it("lets a session close only the terminals it started, except in the reboot window", () => {
    expect(
      invariant("A session closes only the terminals it started."),
    ).toContain("The scheduled reboot window is the one exception");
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
