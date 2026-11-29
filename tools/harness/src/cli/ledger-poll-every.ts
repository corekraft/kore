// `ledger poll-github --every`: one poll each period until the process stops (#2408).
import { pollEvery, type Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { pollOnce } from "./ledger-poll-once.js";

/**
 * Each poll prints one line: the count it recorded, or `poll failed:` and its reason. A failed poll
 * never stops the loop, and the next poll runs in its period.
 */
export async function pollEveryPeriod(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string | undefined,
  everyMs: number,
): Promise<void> {
  await pollEvery({
    everyMs,
    clock: context.deps.clock,
    poll: async () => {
      const polled = await pollOnce(context, ledger, repo, since);
      return polled.ok
        ? {
            ok: true,
            summary: `recorded ${polled.events.length} github event(s)`,
          }
        : { ok: false, message: polled.message };
    },
    log: (text) => context.deps.stdout(`${text}\n`),
  });
}
