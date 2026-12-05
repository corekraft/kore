import {
  carriedRound,
  DecisionError,
  type CarriedOf,
  type CarryPorts,
} from "../decision/index.js";
import { ghJson, type Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { roundPorts } from "./decision-post-dedupe.js";

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

export function carriedOfPort(
  context: CommandContext,
  repo: string,
  ledger: Pick<Ledger, "listOfKind">,
  unreadableOn = false,
): CarriedOf {
  async function view(issue: number): Promise<Obj> {
    const read = await ghJson(context.deps.runner, "issue view", [
      "issue",
      "view",
      String(issue),
      "--repo",
      repo,
      "--json",
      "body,comments",
    ]);
    if (typeof read === "string") {
      throw new DecisionError(
        `The supersession chain cannot be read at #${issue}: ${read} Check that issue with gh issue view ${issue}, then rerun the same command.`,
      );
    }
    return obj(read);
  }
  const ports: CarryPorts = {
    ...roundPorts(ledger, async (issue) => {
      const { comments } = await view(issue);
      return (Array.isArray(comments) ? comments.map(obj) : []).map(
        (comment) => ({
          body: text(comment["body"]),
          url: text(comment["url"]),
        }),
      );
    }),
    body: async (issue) => text((await view(issue))["body"]),
  };
  return async (issue) => {
    try {
      return { value: await carriedRound(ports, issue, unreadableOn) };
    } catch (error) {
      if (error instanceof DecisionError) {
        return { error: error.message };
      }
      throw error;
    }
  };
}
