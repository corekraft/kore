// harness adr move: moves one domain's ADRs into its decisions folder and rewrites every link to them (#2315).
// ADR: 0193

import type { Command } from "../runtime/index.js";
import { AdrError } from "./layout.js";
import { moveDomain, type MoveReport } from "./move.js";

type Deps = Parameters<Command["run"]>[0]["deps"];

/** Runs the move, turning an expected AdrError into exit code 1 with its message on stderr. */
async function withAdrErrors(
  json: boolean,
  deps: Deps,
  body: () => Promise<number>,
): Promise<number> {
  try {
    return await body();
  } catch (error) {
    if (!(error instanceof AdrError)) {
      throw error;
    }
    deps.stderr(
      json
        ? `${JSON.stringify({ error: error.message })}\n`
        : `${error.message}\n`,
    );
    return 1;
  }
}

function describeMove(report: MoveReport): string {
  if (report.moves.length === 0 && report.writes.length === 0) {
    return `Nothing to change: every ${report.slug} ADR is in docs/domains/${report.slug}/decisions and every link is current.\n`;
  }
  const [moved, wrote] = report.dryRun
    ? ["Would move", "Would write"]
    : ["Moved", "Wrote"];
  return [
    ...report.moves.map((m) => `${moved} ${m.from} to ${m.to}\n`),
    ...report.writes.map((path) => `${wrote} ${path}\n`),
  ].join("");
}

export const moveCommand: Command = {
  summary:
    "move one domain's ADRs into its decisions folder and rewrite every link to them",
  operand: "slug",
  options: { "dry-run": "boolean", main: "string" },
  help: {
    purpose:
      "Moves every ADR that docs/decisions/classification.yaml sends to one domain from docs/decisions into docs/domains/<slug>/decisions with git mv, rewrites every Markdown link that resolves to a moved ADR (inline and reference links, each from its own file's folder, and the relative links inside each moved ADR), updates the docs/index.md entries and superseded-by lines that name a moved ADR, and writes docs/decisions/moved.md, which lists every moved ADR and its new path.",
    when: "When a domain's charter has merged and its move ticket in the domain move chain is next. Run it on a branch from fresh main; when its pull request conflicts, rerun it from fresh main rather than rebasing by hand.",
    whenNot:
      "Before the domain's charter is on main, or while any ADR in the tree is missing from the classification list: the command refuses both. To keep an ADR at the root, classify it as platform instead; platform is not a domain to move.",
    flags: {
      "dry-run":
        "Reports the moves and the files it would write, and moves or writes nothing.",
      main: "The git ref the domain's charter must be on, origin/main by default. Run git fetch origin main first, so the ref is current.",
    },
    operand:
      "The domain's slug from docs/domains/context-map.md, such as cli; lowercase letters, digits and dashes.",
    examples: [
      {
        command: "harness adr move cli --dry-run",
        shows:
          "each git mv and each file the move would write, under Would move and Would write, with nothing changed",
      },
      {
        command: "harness adr move cli",
        shows:
          "the moves and writes done, under Moved and Wrote; a second run prints Nothing to change",
      },
    ],
    exits: [
      {
        code: 0,
        meaning:
          "the domain's ADRs are moved and every link rewritten, or with --dry-run the changes are reported",
      },
      {
        code: 1,
        meaning:
          "the slug is missing or is not a slug, the domain's charter is not on the main ref, an ADR is missing from the classification list or the list is malformed, a domain's ADR sits in another domain's folder, or a git command failed; stderr names the fix",
      },
      {
        code: 2,
        meaning:
          "a usage error: a flag the command does not declare, or a flag with no value",
      },
    ],
    effects: {
      kind: "mutates",
      detail:
        "runs git mv for each moved ADR and rewrites the Markdown files that link one, docs/index.md and docs/decisions/moved.md; with --dry-run it writes nothing",
    },
    seeAlso: ["adr show", "adr new"],
  },
  run: ({ json, operand, options, deps }) =>
    withAdrErrors(json, deps, async () => {
      if (operand === undefined) {
        throw new AdrError(
          "Missing domain slug; run `harness adr move <slug>`, such as `harness adr move cli --dry-run`.",
        );
      }
      const root = await deps.root().catch((cause: unknown) => {
        throw new AdrError(
          cause instanceof Error ? cause.message : String(cause),
        );
      });
      const main =
        typeof options["main"] === "string" ? options["main"] : "origin/main";
      const report = await moveDomain(
        { runner: deps.runner, fs: deps.fs },
        root,
        operand,
        { dryRun: options["dry-run"] === true, main },
      );
      deps.stdout(json ? `${JSON.stringify(report)}\n` : describeMove(report));
      return 0;
    }),
};
