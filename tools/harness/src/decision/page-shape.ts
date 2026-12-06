import { RESULTS } from "./page-content-types.js";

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
          record({ id: text, title: text, detail: text }, ["detail"]),
          1,
        ),
      }),
      1,
    ),
    links: list(record({ from: text, to: text, label: text }, ["label"]), 0),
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
      record({
        check: text,
        result: { kind: "choice", values: RESULTS },
        finding: text,
        source: reference,
        date: text,
      }),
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
    ownerSteps: list(text, 1),
    notAsked: list(text, 1),
    evidence: list(reference, 1),
  },
  ["notAsked"],
);
