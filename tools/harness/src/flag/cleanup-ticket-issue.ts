import type { CommandContext } from "../runtime/index.js";
import { formatSender, senderFrom } from "../sender/index.js";
import { LOCAL_ENVIRONMENT } from "./clearance.js";
import { FlagError } from "./overlay.js";

export const CLEANUP_TICKET_LABELS = [
  "ready-for-agent",
  "shape:dev-tooling",
  "product-evidence-activation",
  "tier:factory-3",
];

const ISSUE_URL = /\/issues\/(\d+)\s*$/;

export interface CleanupTicket {
  number: number;
  url: string;
}

export const ticketMarker = (flag: string): string =>
  `cleanup-ticket-flag: ${flag}`;

const MARKER_LINE = /^cleanup-ticket-flag: \S+$/;

export interface PredecessorTicket extends CleanupTicket {
  title: string;
}

function edgeLines(predecessor: PredecessorTicket | undefined): string[] {
  return predecessor === undefined
    ? []
    : [
        "## Edges",
        "",
        `- Needed to build: [${predecessor.title}](${predecessor.url})`,
        "",
      ];
}

function ticketBody(
  flag: string,
  sender: string,
  predecessor: PredecessorTicket | undefined,
): string {
  return [
    sender,
    "",
    "**Shape:** dev-tooling",
    "",
    "## What to build",
    "",
    `\`harness flag activate\` turned \`${flag}\` on in ${LOCAL_ENVIRONMENT} after its proof. Run \`harness flag retire ${flag}\`, then delete the off path, the chart conditions, the \`requires\` entries and the off-path tests of this flag.`,
    "",
    "## Acceptance criteria",
    "",
    `- [ ] \`harness flag retire ${flag}\` has run, and its entries are marked retired.`,
    "- [ ] The off path, the chart conditions and the `requires` entries of the flag are gone.",
    "- [ ] The off-path tests of the flag are gone.",
    "",
    ...edgeLines(predecessor),
    ticketMarker(flag),
    "",
  ].join("\n");
}

async function gh(
  context: CommandContext,
  base: string,
  args: string[],
  input?: string,
): Promise<string> {
  const done = await context.deps.runner.run("gh", args, {
    cwd: base,
    ...(input === undefined ? {} : { input }),
  });
  if (done.code !== 0) {
    throw new FlagError(
      `gh ${args.slice(0, 2).join(" ")} failed: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
    );
  }
  return done.stdout;
}

function parseIssues<T>(text: string): T[] {
  try {
    return JSON.parse(text) as T[];
  } catch {
    throw new FlagError(
      "gh issue list printed text that is not JSON. Check `gh auth status`, then rerun the same command.",
    );
  }
}

export async function findTicket(
  context: CommandContext,
  base: string,
  flag: string,
): Promise<CleanupTicket | undefined> {
  const marker = ticketMarker(flag);
  const issues = parseIssues<CleanupTicket & { body: string }>(
    await gh(context, base, [
      "issue",
      "list",
      "--search",
      `"${marker}" in:body`,
      "--state",
      "all",
      "--json",
      "number,url,body",
      "--limit",
      "100",
    ]),
  );
  const found = issues.find((issue) =>
    issue.body.split("\n").some((line) => line.trim() === marker),
  );
  return found === undefined
    ? undefined
    : { number: found.number, url: found.url };
}

interface ListedActivation extends PredecessorTicket {
  body: string;
  createdAt: string;
}

export async function findPredecessor(
  context: CommandContext,
  base: string,
): Promise<PredecessorTicket | undefined> {
  const issues = parseIssues<ListedActivation>(
    await gh(context, base, [
      "issue",
      "list",
      "--label",
      "product-evidence-activation",
      "--state",
      "open",
      "--json",
      "number,url,title,body,createdAt",
      "--limit",
      "100",
    ]),
  );
  const newest = issues
    .filter((issue) =>
      issue.body.split("\n").some((line) => MARKER_LINE.test(line.trim())),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return newest === undefined
    ? undefined
    : {
        number: newest.number,
        url: newest.url,
        title: newest.title,
      };
}

export async function createTicket(
  context: CommandContext,
  base: string,
  flag: string,
  predecessor?: PredecessorTicket,
): Promise<CleanupTicket> {
  const sender = senderFrom(context.deps.env, "flag activate");
  if ("error" in sender) {
    throw new FlagError(sender.error);
  }
  const url = (
    await gh(
      context,
      base,
      [
        "issue",
        "create",
        "--title",
        `Retire flag ${flag}: delete its off path`,
        ...CLEANUP_TICKET_LABELS.flatMap((label) => ["--label", label]),
        "--body-file",
        "-",
      ],
      ticketBody(flag, formatSender(sender), predecessor),
    )
  ).trim();
  const number = ISSUE_URL.exec(url)?.[1];
  if (number === undefined) {
    throw new FlagError(
      `gh issue create printed "${url}", not an issue URL. Find the ticket on GitHub before running the command again, so a second one is not opened.`,
    );
  }
  return { number: Number(number), url };
}
