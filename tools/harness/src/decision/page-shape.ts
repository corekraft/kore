import { DEFAULT_REPOSITORY } from "../runtime/index.js";

export const LIVE_RUN_ISSUES = `https://github.com/${DEFAULT_REPOSITORY}/issues/`;
export const ISSUE_NUMBER = /^[1-9]\d*$/;

export const RESULTS = ["pass", "work-needed", "fail", "unproven"] as const;

export interface Box {
  readonly title: string;
  readonly detail?: string;
  readonly linkLabel?: string;
}
export interface Group {
  readonly label: string;
  readonly boxes: readonly Box[];
}
export interface Panel {
  readonly title: string;
  readonly groups: readonly Group[];
  readonly caption?: string;
}
export interface Diagram {
  readonly today: Panel;
  readonly after: Panel;
}
export interface Reference {
  readonly label: string;
  readonly url: string;
}
export interface Finding {
  readonly check: string;
  readonly result: (typeof RESULTS)[number];
  readonly finding: string;
  readonly source: Reference;
  readonly date: string;
  readonly settledBy?: Reference;
}
export interface Option {
  readonly name: string;
  readonly summary: string;
  readonly gains: readonly string[];
  readonly costs: readonly string[];
  readonly undo: string;
  readonly reply: string;
  readonly recommended: boolean;
}
export interface Loss {
  readonly option: string;
  readonly reason: string;
}
export interface Bill {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly note?: string;
}
export interface PageContent {
  readonly title: string;
  readonly question: string;
  readonly recommendation: string;
  readonly cost: string;
  readonly intent: readonly string[];
  readonly diagrams: readonly Diagram[];
  readonly research: readonly Finding[];
  readonly options: readonly Option[];
  readonly why: {
    readonly reasons: readonly string[];
    readonly losses: readonly Loss[];
  };
  readonly bill?: Bill;
  readonly ownerSteps: readonly string[];
  readonly notAsked?: readonly string[];
  readonly evidence: readonly Reference[];
}

export type Shape =
  | { kind: "text" }
  | { kind: "url" }
  | { kind: "flag" }
  | { kind: "choice"; values: readonly string[] }
  | { kind: "list"; item: Shape; min: number }
  | {
      kind: "record";
      fields: Readonly<Record<string, Shape>>;
      optional?: readonly string[];
    };

const text: Shape = { kind: "text" };
const url: Shape = { kind: "url" };
const list = (item: Shape, min: number): Shape => ({ kind: "list", item, min });
const record = (
  fields: Record<string, Shape>,
  optional: readonly string[] = [],
): Shape => ({ kind: "record", fields, optional });

const reference = record({ label: text, url });
const panel = record(
  {
    title: text,
    groups: list(
      record({
        label: text,
        boxes: list(
          record({ title: text, detail: text, linkLabel: text }, [
            "detail",
            "linkLabel",
          ]),
          1,
        ),
      }),
      1,
    ),
    caption: text,
  },
  ["caption"],
);

export const PAGE: Shape = record(
  {
    title: text,
    question: text,
    recommendation: text,
    cost: text,
    intent: list(text, 1),
    diagrams: list(record({ today: panel, after: panel }), 1),
    research: list(
      record(
        {
          check: text,
          result: { kind: "choice", values: RESULTS },
          finding: text,
          source: reference,
          date: text,
          settledBy: reference,
        },
        ["settledBy"],
      ),
      1,
    ),
    options: list(
      record({
        name: text,
        summary: text,
        gains: list(text, 1),
        costs: list(text, 1),
        undo: text,
        reply: text,
        recommended: { kind: "flag" },
      }),
      2,
    ),
    why: record({
      reasons: list(text, 1),
      losses: list(record({ option: text, reason: text }), 0),
    }),
    bill: record(
      { columns: list(text, 1), rows: list(list(text, 1), 1), note: text },
      ["note"],
    ),
    ownerSteps: list(text, 1),
    notAsked: list(text, 1),
    evidence: list(reference, 1),
  },
  ["notAsked", "bill"],
);
