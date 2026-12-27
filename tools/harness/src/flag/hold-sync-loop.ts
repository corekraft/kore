import { pollEvery, type PollStep } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";

const HOLD_SYNC_EVERY_MS = 60_000;

export interface HoldSyncLoopInput {
  context: CommandContext;
  run: (context: CommandContext) => Promise<number>;
  stopped?: () => boolean;
}

export function holdSyncLoop(input: HoldSyncLoopInput): Promise<void> {
  const { context, run } = input;
  return pollEvery({
    everyMs: HOLD_SYNC_EVERY_MS,
    clock: context.deps.clock,
    poll: async (): Promise<PollStep> => {
      const code = await run(context);
      return code === 0
        ? { ok: true, summary: "" }
        : {
            ok: false,
            message: `flag app hold-sync exited with code ${code}. Run \`harness flag app hold-sync\` to see its reason.`,
          };
    },
    log: (line) => {
      if (line.length > 0) {
        context.deps.stderr(`${line}\n`);
      }
    },
    stopped: () => input.stopped?.() === true,
  });
}
