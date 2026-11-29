// Renders a checkout's charts with kore's cluster-free platform render (#2466), and reads the render back as one text (plan 18, Step 7).
import { join } from "node:path";
import type { FileSystem, Runner } from "../runtime/index.js";

/** The two file-system calls the render reads its output with. */
type ReadsOutput = Pick<FileSystem, "readdir" | "readFile">;

/** The environment every rehearsal renders: a rehearsal runs locally, never on a cluster (ADR 0194). */
export const RENDER_ENVIRONMENT = "local";

/** A render's text, or the reason it produced none. */
export type OfflineRender =
  { ok: true; text: string } | { ok: false; reason: string };

export interface OfflineRenderInput {
  /** The checkout kore is run in; its own charts and overlays are the ones rendered. */
  checkout: string;
  /** The built kore CLI, run with node. */
  kore: string;
  /** A directory the render writes one file per chart into; removed once the text is read. */
  outDir: string;
}

/** The first lines of a failed render's output, which name the cause, joined on one line. */
function reasonOf(code: number, output: string): string {
  const lines = output
    .trim()
    .split("\n")
    .filter((line) => line.trim() !== "");
  return `kore exited ${code}: ${lines.slice(0, 8).join(" ")}`;
}

/**
 * The names in the output directory. A directory that does not exist is an empty listing, since
 * the render wrote nothing there; any other read failure is raised, never reported as no chart.
 */
async function listingOf(fs: ReadsOutput, dir: string): Promise<string[]> {
  try {
    return await fs.readdir(dir);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

/**
 * Renders the checkout's charts with `kore platform render --offline`, which makes no cluster
 * call and skips raw manifest components. The chart files are read back in name order, so the
 * text is the same for the same charts. A render that fails or writes no chart is not a text
 * to compare, and its output directory is removed whatever happened.
 */
export async function offlineRender(
  { runner, fs }: { runner: Runner; fs: ReadsOutput },
  { checkout, kore, outDir }: OfflineRenderInput,
): Promise<OfflineRender> {
  try {
    const done = await runner.run(
      "node",
      [
        kore,
        "platform",
        "render",
        "--offline",
        "--environment",
        RENDER_ENVIRONMENT,
        "--output",
        outDir,
      ],
      { cwd: checkout },
    );
    if (done.code !== 0) {
      return {
        ok: false,
        reason: reasonOf(done.code, `${done.stderr}\n${done.stdout}`),
      };
    }
    const names = (await listingOf(fs, outDir))
      .filter((name) => name.endsWith(".yaml"))
      .sort();
    if (names.length === 0) {
      return {
        ok: false,
        reason: `kore platform render --offline wrote no chart to ${outDir}`,
      };
    }
    let text = "";
    for (const name of names) {
      const chart = await fs.readFile(join(outDir, name));
      text += chart.endsWith("\n") ? chart : `${chart}\n`;
    }
    return { ok: true, text };
  } finally {
    await runner.run("rm", ["-rf", outDir]);
  }
}
