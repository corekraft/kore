import type { Runner } from "../runtime/index.js";
import type { FlagStage } from "./manifest.js";
import type {
  StageClockTicket,
  StageClockTicketGh,
  StageClockTicketRequest,
} from "./stage-clock-ticket-open.js";

interface ListedTicket {
  number: number;
  url: string;
  body: string;
}

function failedList(flag: string, stage: FlagStage, stderr: string): Error {
  return new Error(
    `gh issue list failed for flag ${flag} stage ${stage}: ${stderr.trim()}. Check gh auth status, then run the command again.`,
  );
}

function unreadableList(flag: string, stage: FlagStage): Error {
  return new Error(
    `gh returned unreadable tickets for flag ${flag} stage ${stage}. Run the command again.`,
  );
}

function failedCreate(stderr: string): Error {
  return new Error(
    `gh issue create failed: ${stderr.trim()}. Check gh auth status, then run the command again.`,
  );
}

function unreadableCreate(stdout: string): Error {
  return new Error(
    `gh issue create printed "${stdout.trim()}", which ends in no ticket number. Check the open tickets before you run the command again, because a ticket may exist.`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
  }
}

function markerLine(flag: string, stage: FlagStage): string {
  return `stage-clock-ticket: ${flag} ${stage}`;
}

function holdsMarker(body: string, marker: string): boolean {
  return body.split(/\r?\n/).includes(marker);
}

function listedTicketOf(row: unknown): ListedTicket | undefined {
  if (!isRecord(row)) {
    return undefined;
  }
  const number = row["number"];
  const url = row["url"];
  const body = row["body"];
  if (
    !isWholeNumber(number) ||
    typeof url !== "string" ||
    typeof body !== "string"
  ) {
    return undefined;
  }
  return { number, url, body };
}

function listedTicketsOf(
  stdout: string,
  flag: string,
  stage: FlagStage,
): ListedTicket[] {
  const parsed = parseJson(stdout);
  if (!Array.isArray(parsed)) {
    throw unreadableList(flag, stage);
  }
  const rows: unknown[] = parsed;
  return rows.map((row) => {
    const ticket = listedTicketOf(row);
    if (ticket === undefined) {
      throw unreadableList(flag, stage);
    }
    return ticket;
  });
}

function listArgs(repo: string, flag: string, stage: FlagStage): string[] {
  return [
    "issue",
    "list",
    "--repo",
    repo,
    "--state",
    "open",
    "--label",
    "product-app-flags",
    "--search",
    `${markerLine(flag, stage)} in:body`,
    "--json",
    "number,url,body",
    "--limit",
    "100",
  ];
}

function createArgs(repo: string, request: StageClockTicketRequest): string[] {
  const labels = request.labels.flatMap((label) => ["--label", label]);
  return [
    "issue",
    "create",
    "--repo",
    repo,
    "--title",
    request.title,
    "--body-file",
    "-",
    ...labels,
  ];
}

function createdTicketOf(stdout: string): StageClockTicket {
  const url = stdout.trim();
  const digits = /\/(\d+)$/.exec(url)?.[1];
  if (digits === undefined) {
    throw unreadableCreate(stdout);
  }
  return { number: Number(digits), url };
}

export function stageClockGhOf(
  runner: Pick<Runner, "run">,
  repo: string,
): StageClockTicketGh {
  return {
    async listOpenTickets(flag, stage) {
      const done = await runner.run("gh", listArgs(repo, flag, stage));
      if (done.code !== 0) {
        throw failedList(flag, stage, done.stderr);
      }
      const marker = markerLine(flag, stage);
      return listedTicketsOf(done.stdout, flag, stage)
        .filter((ticket) => holdsMarker(ticket.body, marker))
        .map(({ number, url }) => ({ number, url }));
    },
    async createTicket(request) {
      const done = await runner.run("gh", createArgs(repo, request), {
        input: request.body,
      });
      if (done.code !== 0) {
        throw failedCreate(done.stderr);
      }
      return createdTicketOf(done.stdout);
    },
  };
}
