import { listItemSpans, nextBlocks, type ItemSpan } from "../plan/index.js";

export type StepState = "done" | "now" | "blocked" | "next" | "later";

export type TicketState = "open" | "completed" | "not_planned";

export interface TicketFact {
  state: TicketState;
  blockedBy: readonly string[] | null;
}

export type TicketFacts = ReadonlyMap<string, TicketFact>;

export interface PlanStep {
  title: string;
  state: StepState;
  link: string | null;
  proofLink: string | null;
  reason: "blocked-by links unknown" | null;
}

export interface PlanReading {
  purpose: string | null;
  steps: PlanStep[];
}

const HEADING = /^#{2,3} (.+)$/;
const CHECKLIST = /^- \[[ xX]\]/;
const CHECKED = /^- \[[xX]\]/;
const TICKET_LINK = /https:\/\/github\.com\/[^\s)]+\/(?:issues|pull)\/\d+/;
const FIRST_SENTENCE = /^.*?[.!?](?=\s|$)/;
const STEP_PREFIX = /^Step \d+: /;

interface Section {
  title: string;
  text: string;
}

interface Item {
  checked: boolean;
  link: string | null;
}

interface Row {
  title: string;
  items: Item[];
  holdsNext: boolean;
}

interface Judged {
  title: string;
  open: boolean;
  blocked: boolean;
  blockedCause: "blocked-by links unknown" | null;
  now: boolean;
  link: string | null;
  proofLink: string | null;
}

export function readPlan(markdown: string, tickets: TicketFacts): PlanReading {
  const judged = rowsOf(markdown).map((row) => judge(row, tickets));
  const nowIndex = judged.findIndex((row) => row.now);
  const nextIndex =
    nowIndex === -1
      ? -1
      : judged.findIndex(
          (row, index) =>
            index > nowIndex && row.open && !row.now && !row.blocked,
        );
  return {
    purpose: purposeOf(markdown),
    steps: judged.map((row, index): PlanStep => ({
      title: row.title,
      state: stateOf(row, index === nextIndex),
      link: row.link,
      proofLink: row.proofLink,
      reason: row.blockedCause,
    })),
  };
}

function sectionsOf(markdown: string): Section[] {
  return markdown.split(/^(?=#{2,3} )/m).flatMap((part) => {
    const [heading = "", ...rest] = part.split("\n");
    const match = HEADING.exec(heading);
    return match
      ? [{ title: match[1]?.trim() ?? "", text: rest.join("\n") }]
      : [];
  });
}

function rowsOf(markdown: string): Row[] {
  return sectionsOf(markdown).flatMap(({ title, text }) => {
    const items = listItemSpans(text)
      .filter((span) => CHECKLIST.test(span.text))
      .map(itemOf);
    return items.length === 0
      ? []
      : [
          {
            title: titleOf(title),
            items,
            holdsNext: nextBlocks(text).length > 0,
          },
        ];
  });
}

function titleOf(heading: string): string {
  return heading.replace(STEP_PREFIX, "");
}

function itemOf(span: ItemSpan): Item {
  return {
    checked: CHECKED.test(span.text),
    link: TICKET_LINK.exec(span.text)?.[0] ?? null,
  };
}

function judge(row: Row, tickets: TicketFacts): Judged {
  const open = row.items.filter((item) => !itemDone(item, tickets));
  const done = row.items.filter((item) => itemDone(item, tickets));
  const isOpen = open.length > 0;
  const blocked =
    isOpen && open.every((item) => waitsOnBlocker(item, tickets));
  const blockedCause =
    blocked && open.some((item) => unknownBlockers(item, tickets))
      ? "blocked-by links unknown"
      : null;
  return {
    title: row.title,
    open: isOpen,
    blocked,
    blockedCause,
    now: isOpen && row.holdsNext,
    link: open[0]?.link ?? null,
    proofLink: done.find((item) => item.link !== null)?.link ?? null,
  };
}

function itemDone(item: Item, tickets: TicketFacts): boolean {
  const fact = factOf(item, tickets);
  return fact === undefined ? item.checked : fact.state === "completed";
}

function factOf(item: Item, tickets: TicketFacts): TicketFact | undefined {
  return item.link === null ? undefined : tickets.get(item.link);
}

function waitsOnBlocker(item: Item, tickets: TicketFacts): boolean {
  const fact = factOf(item, tickets);
  return (
    fact !== undefined &&
    (fact.blockedBy === null ||
      fact.blockedBy.some((blocker) => {
        const state = tickets.get(blocker)?.state;
        return state === undefined || state === "open";
      }))
  );
}

function unknownBlockers(item: Item, tickets: TicketFacts): boolean {
  const fact = factOf(item, tickets);
  return (
    fact !== undefined &&
    (fact.blockedBy === null ||
      fact.blockedBy.some((blocker) => tickets.get(blocker) === undefined))
  );
}

function stateOf(row: Judged, isNext: boolean): StepState {
  if (!row.open) {
    return "done";
  }
  if (row.blocked) {
    return "blocked";
  }
  if (row.now) {
    return "now";
  }
  return isNext ? "next" : "later";
}

function purposeOf(markdown: string): string | null {
  const section = sectionsOf(markdown).find(({ title }) => title === "Purpose");
  const [paragraph = ""] = (section?.text ?? "").trim().split(/\n\s*\n/);
  const line = paragraph.replace(/\s+/g, " ").trim();
  return line === "" ? null : (FIRST_SENTENCE.exec(line)?.[0] ?? line);
}
