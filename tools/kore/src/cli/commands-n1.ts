import { resolve } from "node:path";
import { gitAppSource, n1Range } from "../delivery/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

export async function n1Command(context: CommandContext): Promise<number> {
  const { parsed, runner } = context;
  const dir = parsed.positional[0];
  if (dir === undefined) {
    throw new Error(
      "n1 needs the app directory: kore n1 <dir> --base <ref> --apply <executable> --previous-suite <executable>",
    );
  }
  const base = stringFlag(parsed, "base");
  if (base === undefined) {
    throw new Error(
      "n1 needs --base <ref>, the commit the previous release was built from",
    );
  }
  const apply = stringFlag(parsed, "apply");
  const previousSuite = stringFlag(parsed, "previous-suite");
  const result = await n1Range(
    gitAppSource({ runner, dir, base, readText: async () => undefined }),
    {
      runner,
      dir,
      baseEnv: { ...process.env, N1_BASE_COMMIT: base },
      apply: apply === undefined ? undefined : resolve(dir, apply),
      previousSuite:
        previousSuite === undefined ? undefined : resolve(dir, previousSuite),
      databaseUrl: process.env.KORE_EVAL_SCRATCH_DATABASE_URL,
    },
  );
  const failed = result.failures.length > 0;
  print(
    {
      verdict: failed ? "fail" : "pass",
      ran: result.ran,
      failures: result.failures,
    },
    true,
  );
  return failed ? 1 : 0;
}
