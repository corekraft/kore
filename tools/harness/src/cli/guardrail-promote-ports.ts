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
import { ownerStopOf } from "./owner-stop-gate.js";
import { ownerLogin } from "./poll-helpers.js";

const SETTINGS_PATH = ".claude/settings.json";

export async function refuseUnderOwnerStop(
  context: CommandContext,
  main: string,
  repo: string,
): Promise<void> {
  const owner = await ownerLogin(context, repo);
  if (typeof owner !== "string") {
    throw new GuardrailError(owner.error);
  }
  const stop = await ownerStopOf(context, main, repo, owner);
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

export async function promotePorts(
  { deps }: CommandContext,
  { repo, ledger, idea }: { repo: string; ledger: Ledger; idea: string },
): Promise<PromotePorts> {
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
    commented: async (issue, marker) => {
      const view = await deps.runner.run(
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
    },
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
