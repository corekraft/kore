import { join } from "node:path";
import type { ResearcherPort } from "../decision/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { briefArgs } from "../session/index.js";

const ROLE = "researcher";

export function researcherPortOf(
  runner: Runner,
  root: string,
  fs: FileSystem,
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
          ...(await briefArgs(fs, root, name, brief)),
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
