// `ledger poll-github --every`: one poll each period until the process stops (#2408).
import { pollEvery, writePollStamp, type Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { pollOnce } from "./ledger-poll-once.js";

/**
 * Each poll prints one line: the count it recorded, or `poll failed:` and its reason; a poll whose
 * listing ran past its page bound adds a `warning:` line for it. A failed poll
 * never stops the loop, and the next poll runs in its period. Only a poll from this loop stamps the
 * ledger after it succeeds, so session starts skip only for a scheduled poll (#2459).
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
      if (!polled.ok) {
        return { ok: false, message: polled.message };
      }
      const { fs, clock } = context.deps;
      await writePollStamp(fs, clock, ledger.path);
      return {
        ok: true,
        summary: [
          `recorded ${polled.events.length} github event(s)`,
          ...(polled.warnings ?? []).map((w) => `warning: ${w}`),
        ].join("\n"),
      };
    },
    log: (text) => context.deps.stdout(`${text}\n`),
  });
}
