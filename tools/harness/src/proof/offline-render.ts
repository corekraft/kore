import { join } from "node:path";
import type { FileSystem, Runner } from "../runtime/index.js";

type ReadsOutput = Pick<FileSystem, "readdir" | "readFile">;

export const RENDER_ENVIRONMENT = "local";

export type OfflineRender =
  { ok: true; text: string } | { ok: false; reason: string };

export interface OfflineRenderInput {
  checkout: string;
  kore: string;
  outDir: string;
}

function reasonOf(code: number, output: string): string {
  const lines = output
    .trim()
    .split("\n")
    .filter((line) => line.trim() !== "");
  return `kore exited ${code}: ${lines.slice(0, 8).join(" ")}`;
}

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
