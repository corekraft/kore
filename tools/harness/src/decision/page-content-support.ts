import type { PageContent } from "./page-content-types.js";

const BASE: PageContent = {
  title: "Keep the backup bucket off-host",
  question: "Should backups leave the host?",
  recommendation: "Yes, send them to a second provider.",
  cost: "About 4 euro a month.",
  intent: ["A lost host loses its backups too.", "A second copy fixes that."],
  diagrams: [
    {
      today: {
        title: "Today",
        groups: [
          {
            label: "Host",
            boxes: [
              { title: "Database", detail: "daily dump" },
              { title: "Local disk", linkLabel: "writes" },
            ],
          },
        ],
        caption: "Both live on one host.",
      },
      after: {
        title: "After",
        groups: [
          { label: "Host", boxes: [{ title: "Database" }] },
          {
            label: "Provider",
            boxes: [{ title: "Bucket", linkLabel: "copies each dump" }],
          },
        ],
      },
    },
  ],
  research: [
    {
      check: "Does the provider support object lock?",
      result: "pass",
      finding: "Object lock is documented.",
      source: { label: "Provider docs", url: "https://example.com/docs" },
      date: "2026-12-01",
    },
  ],
  options: [
    {
      name: "Second provider",
      summary: "Copy each dump to a bucket at another provider.",
      gains: ["Survives a host loss"],
      costs: ["4 euro a month"],
      undo: "Delete the bucket.",
      reply: "option 1",
      recommended: true,
    },
    {
      name: "Do nothing",
      summary: "Keep one copy on the host.",
      gains: ["No cost"],
      costs: ["A host loss loses the data"],
      undo: "Nothing to undo.",
      reply: "option 2",
      recommended: false,
    },
  ],
  why: {
    reasons: ["It is the only option that survives a host loss."],
    losses: [
      {
        option: "Do nothing",
        reason: "It keeps the single point of failure.",
      },
    ],
  },
  bill: {
    columns: ["Backups a day", "Monthly bill"],
    rows: [
      ["300 MB", "$0"],
      ["5 GB", "about $2.18"],
    ],
    note: "Real sizes are not measured yet.",
  },
  ownerSteps: ["Open an account at the provider and pay the first invoice."],
  notAsked: ["The bucket name was chosen by the factory."],
  evidence: [{ label: "Issue 3459", url: "https://example.com/issue" }],
};

export const validContent = (): PageContent => structuredClone(BASE);
