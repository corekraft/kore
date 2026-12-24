import { resolve } from "node:path";
import {
  GuardrailError,
  INVENTORY_PATH,
  denyList,
  parseInventory,
  settingsWithDeny,
  type PromotePorts,
} from "../guardrail/index.js";
import { IdeaRepository } from "../idea/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { issueNumberOf, trustedIssueComments } from "./marker-author-reads.js";
import { ownerStopOf } from "./owner-stop-gate.js";
import { markerTrustFor, ownerLogin } from "./poll-helpers.js";

const SETTINGS_PATH = ".claude/settings.json";

export async function refuseUnderOwnerStop(
  context: CommandContext,
  repo: string,
): Promise<void> {
  const owner = await ownerLogin(context, repo);
  if (typeof owner !== "string") {
    throw new GuardrailError(owner.error);
  }
  const stop = await ownerStopOf(context, repo, owner);
  if ("error" in stop) {
    throw new GuardrailError(stop.error);
  }
  if (stop.stopped) {
    throw new GuardrailError(stop.reason);
  }
}

export async function readScan(
  { deps }: CommandContext,
  path: string,
): Promise<unknown> {
  let text: string;
  try {
    text = await deps.fs.readFile(resolve(deps.cwd, path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    throw new GuardrailError(
      `${path} does not exist. Save the output of \`harness hook retro-scan --strict\` there, then rerun.`,
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new GuardrailError(
      `${path} is not JSON. Pass the output of \`harness hook retro-scan --strict\`.`,
    );
  }
}

async function commentedOn(
  context: CommandContext,
  root: string,
  repo: string,
  issue: string,
  marker: string,
): Promise<boolean> {
  const trust = await markerTrustFor(context);
  if ("error" in trust) {
    throw new GuardrailError(trust.error);
  }
  if (trust.value !== undefined) {
    const number = issueNumberOf(issue);
    if ("error" in number) {
      throw new GuardrailError(number.error);
    }
    const read = await trustedIssueComments(
      context,
      repo,
      number.value,
      trust.value,
    );
    if ("error" in read) {
      throw new GuardrailError(read.error);
    }
    return read.value.some((c) => c.body.includes(marker));
  }
  const view = await context.deps.runner.run(
    "gh",
    ["issue", "view", issue, "--repo", repo, "--json", "comments"],
    { cwd: root },
  );
  if (view.code !== 0) {
    throw new GuardrailError(
      `gh issue view failed for issue #${issue}: ${view.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
    );
  }
  const { comments } = JSON.parse(view.stdout) as {
    comments?: { body?: string }[];
  };
  return (comments ?? []).some((c) => c.body?.includes(marker) === true);
}

export async function promotePorts(
  context: CommandContext,
  { repo, ledger, idea }: { repo: string; ledger: Ledger; idea: string },
): Promise<PromotePorts> {
  const { deps } = context;
  const root = await deps.root();
  const inventoryText = await deps.fs.readFile(`${root}/${INVENTORY_PATH}`);
  return {
    inventory: parseInventory(inventoryText),
    inventoryText,
    idea: await new IdeaRepository(deps.fs, deps.clock, root).get(idea),
    env: deps.env,
    writeInventory: (text) =>
      deps.fs.writeFile(`${root}/${INVENTORY_PATH}`, text),
    syncDeny: async (inventory) => {
      const path = `${root}/${SETTINGS_PATH}`;
      await deps.fs.writeFile(
        path,
        settingsWithDeny(await deps.fs.readFile(path), denyList(inventory)),
      );
    },
    commented: (issue, marker) =>
      commentedOn(context, root, repo, issue, marker),
    activations: async () =>
      (await ledger.list({ kind: "guardrail.activated" })).events.flatMap(
        (e) => (e.label === undefined ? [] : [e.label]),
      ),
    comment: async (issue, body) => {
      const posted = await deps.runner.run(
        "gh",
        ["issue", "comment", issue, "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (posted.code !== 0) {
        throw new GuardrailError(
          `gh issue comment failed for issue #${issue}, so nothing was changed: ${posted.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
    },
    recordEvent: async (label, number) => {
      const written = await ledger.record({
        source: "claude",
        kind: "guardrail.activated",
        occurredAt: deps.clock.now().toISOString(),
        idea: number,
        label,
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}
