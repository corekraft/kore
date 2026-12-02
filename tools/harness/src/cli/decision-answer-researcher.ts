// The researcher port decision answer starts a free-text reply's researcher through (#2259, slice 3): it runs
// `session spawn --role researcher --no-wait` through the injected runner, from the repository root, and waits for
// nothing: the researcher posts its reading, which the next run reads. Split from decision-answer-commands.ts so
// that file stays within its line budget.
import { join } from "node:path";
import type { ResearcherPort } from "../decision/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { briefFlags } from "../session/index.js";

/** The agent definition a reply's researcher launches from; its model and effort come from that definition. */
const ROLE = "researcher";

/**
 * The port that starts the researcher through the harness's own `session spawn`, run from the checkout at root. A brief
 * over the inline limit is written under the checkout and passed as --brief-file (#3037).
 */
export function researcherPortOf(
  runner: Runner,
  root: string,
  fs: Pick<FileSystem, "writeFile">,
): ResearcherPort {
  return {
    async spawn({ name, brief }) {
      const done = await runner.run(
        "node",
        [
          join(root, "skills", "bin", "harness.mjs"),
          "session",
          "spawn",
          "--role",
          ROLE,
          "--name",
          name,
          ...(await briefFlags(fs, root, name, brief)),
          "--no-wait",
        ],
        { cwd: root },
      );
      if (done.code !== 0) {
        const cause = done.stderr.trim() || "no output";
        return {
          ok: false,
          error: `session spawn failed for ${name}: ${cause}`,
        };
      }
      return { ok: true };
    },
  };
}
