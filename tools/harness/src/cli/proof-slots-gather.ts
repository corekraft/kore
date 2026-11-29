// Reads what `proof slots` plans from: each capability's flag and items, the open issues and their graph, each issue's lanes-ready position, the open pull requests and the rehearsal records. Each read is one call, and none writes.
import { repositoryTree } from "../capability/index.js";
import { readDomainDocuments, type Capability } from "../kb/index.js";
import {
  buildWorkGraph,
  GraphBuildError,
  GraphReadError,
  readGraphIssues,
  readRanking,
  RankingError,
} from "../plan/index.js";
import {
  ProofError,
  readRehearsals,
  slotCandidates,
  type OpenPull,
  type SlotCandidate,
} from "../proof/index.js";
import type { CommandContext } from "../runtime/index.js";
import { bdPriorities } from "./queue-bd.js";
import { gh, repoName } from "./queue-gh.js";
import { positionsOf } from "./proof-slots-lanes.js";

/** A pull request body's references to issues, as the pull request template writes them. */
const REFERENCE = /Refs #(\d+)/g;

/** Each flag's items: the issues of every capability that names the flag. A capability with no flag adds nothing. */
function flagItemsOf(
  capabilities: readonly Capability[],
): Map<string, number[]> {
  const flags = new Map<string, number[]>();
  for (const capability of capabilities) {
    if (capability.flag.kind === "flag") {
      const items = flags.get(capability.flag.name) ?? [];
      flags.set(capability.flag.name, [
        ...new Set([...items, ...capability.items]),
      ]);
    }
  }
  return flags;
}

/** The open pull requests' rows as gh returned them; output that is not a list is refused, naming the fix. */
function rowsOf(text: string): Record<string, unknown>[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    value = undefined;
  }
  if (!Array.isArray(value)) {
    throw new ProofError(
      "gh returned unreadable pull request rows; rerun the command.",
    );
  }
  return value.filter(
    (row): row is Record<string, unknown> =>
      typeof row === "object" && row !== null,
  );
}

/** Each open pull request with a head, and the issues its body refs. */
function pullsOf(rows: readonly Record<string, unknown>[]): OpenPull[] {
  return rows.flatMap((row) => {
    const number = row["number"];
    const head = row["headRefOid"];
    if (typeof number !== "number" || typeof head !== "string") {
      return [];
    }
    const body = typeof row["body"] === "string" ? row["body"] : "";
    const issues = [...body.matchAll(REFERENCE)].map((match) =>
      Number(match[1]),
    );
    return [{ number, head, issues }];
  });
}

/** A read the planner refuses (a graph it cannot build, a ranking it cannot read) is this command's refusal, carrying the fix its message names. */
async function refusing<T>(read: () => T | Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (
      error instanceof GraphBuildError ||
      error instanceof GraphReadError ||
      error instanceof RankingError
    ) {
      throw new ProofError(error.message);
    }
    throw error;
  }
}

/** Every flag's slot candidate, read from the repository, GitHub, bd and the rehearsal records. */
export async function gatherSlots(
  context: CommandContext,
  root: string,
): Promise<SlotCandidate[]> {
  const { deps } = context;
  const documents = readDomainDocuments(
    await repositoryTree(deps.runner, deps.fs, root),
  );
  const [problem] = documents.problems;
  if (problem !== undefined) {
    throw new ProofError(
      `A capability record cannot be read, so the flags it names cannot be ordered: ${problem.message} (${problem.file}:${problem.line}). ${problem.fix}`,
    );
  }
  const repo = await repoName(context, root);
  const issues = await refusing(() =>
    readGraphIssues(deps.runner, repo, { kind: "open" }),
  );
  const graph = await refusing(() => buildWorkGraph(issues));
  const priorities = await bdPriorities(deps.runner, root);
  const ranking = await refusing(() => readRanking(deps));
  const positions = positionsOf(issues, graph, priorities, ranking);
  const rows = rowsOf(
    await gh(
      context,
      [
        "pr",
        "list",
        "--state",
        "open",
        "--json",
        "number,headRefOid,body",
        "--repo",
        repo,
        "--limit",
        "200",
      ],
      root,
    ),
  );
  return slotCandidates({
    flags: flagItemsOf(documents.capabilities),
    pulls: pullsOf(rows),
    rehearsals: await readRehearsals(deps.fs, root),
    graph: {
      files: new Map(
        [...graph.nodes].map(([number, node]) => [number, node.files]),
      ),
      edges: graph.edges,
    },
    orderOf: (issue) => positions.get(issue),
  });
}
