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
  const text = await deps.fs.readFile(resolve(deps.cwd, path));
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
    comment: async (issue, body) => {
      const posted = await deps.runner.run(
        "gh",
        ["issue", "comment", issue, "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (posted.code !== 0) {
        throw new GuardrailError(
          `The guardrail is enforced and recorded, but gh issue comment failed for issue #${issue}: ${posted.stderr.trim()}. Say so on the issue by hand.`,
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
