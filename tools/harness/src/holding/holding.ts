import { createHash } from "node:crypto";
import type { Runner, RunOptions, RunResult } from "../runtime/index.js";
import {
  COMMIT_ID,
  HoldingError,
  parseManifest,
  refusal,
  type ManifestFile,
} from "./manifest.js";
import { requireClean } from "./secrets.js";

export const HOLDING_REPOSITORY =
  "https://github.com/corekraft/agent-runtime-holding.git";

const SAFE = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "transfer.fsckObjects=true",
  "--literal-pathspecs",
];
const GIT_MS = 120_000;
const LISTED = /^(\d+) (\w+) ([0-9a-f]+)\t(.*)$/s;

export type Entry =
  | { path: string; mode: string; blob: string }
  | { path: string; deleted: true };

export interface Checked {
  commit: string;
  ticket: number;
  base: string;
  entries: Entry[];
}

type Held = Map<string, { mode: string; type: string; blob: string }>;

const failed = (args: string[], { stderr }: RunResult): HoldingError =>
  new HoldingError(
    `\`git ${args.join(" ")}\` failed: ${stderr.trim()}. Fix the cause that git names (\`gh auth status\` shows the access to a private repository), then run it again.`,
  );

export class Holding {
  constructor(
    private readonly runner: Runner,
    private readonly root: string,
  ) {}

  async check(commit: string): Promise<Checked> {
    if (!COMMIT_ID.test(commit)) {
      throw new HoldingError(
        `\`${commit}\` is not a holding commit. Give the 40 hex characters that the verdict names.`,
      );
    }
    await this.git(["fetch", "--no-tags", HOLDING_REPOSITORY, commit]);
    const about = await this.git(["cat-file", "commit", commit]);
    await this.clean("The text of the holding commit", about);
    const held = await this.listed(["-r", "-z", "--full-tree", commit]);
    const manifest = held.get("manifest.json");
    if (manifest === undefined) {
      throw refusal("The commit holds no manifest.json.");
    }
    const named = await this.git(["cat-file", "blob", manifest.blob]);
    await this.clean("manifest.json", named);
    const { ticket, base, files } = parseManifest(named);
    const names = [...held.keys(), ...files.map(({ path }) => path)];
    await this.clean("A file name", names.join("\n"));
    await this.unmoved(commit, ticket);
    await this.onMain(base);
    this.allNamed(held, files);
    const entries: Entry[] = [];
    for (const file of files) {
      entries.push(await this.entry(base, held, file));
    }
    return { commit, ticket, base, entries };
  }

  private async clean(where: string, text: string): Promise<void> {
    await requireClean(this.runner, this.root, [{ where, text }]);
  }

  private run(args: string[], options: RunOptions = {}): Promise<RunResult> {
    return this.runner.run("git", [...SAFE, ...args], {
      ...options,
      cwd: this.root,
      timeoutMs: GIT_MS,
    });
  }

  private async git(args: string[], options: RunOptions = {}): Promise<string> {
    const done = await this.run(args, options);
    if (done.code !== 0) {
      throw failed(args, done);
    }
    return done.stdout;
  }

  private async listed(args: string[]): Promise<Held> {
    const out = await this.git(["ls-tree", ...args]);
    return new Map(
      out.split("\0").flatMap((line) => {
        const [, mode, type, blob, path] = LISTED.exec(line) ?? [];
        return path === undefined
          ? []
          : [[path, { mode: mode!, type: type!, blob: blob! }] as const];
      }),
    );
  }

  private async unmoved(commit: string, ticket: number): Promise<void> {
    const branch = `refs/heads/ticket/${ticket}`;
    const head = await this.git(["ls-remote", HOLDING_REPOSITORY, branch]);
    if (head.split("\t")[0] !== commit) {
      throw refusal(
        `The branch ticket/${ticket} moved: it no longer holds the commit that the verdict names.`,
      );
    }
  }

  private async onMain(base: string): Promise<void> {
    await this.git(["fetch", "--no-tags", "origin", "main"]);
    const args = ["merge-base", "--is-ancestor", base, "origin/main"];
    const done = await this.run(args);
    if (done.code === 1) {
      throw refusal(`The base ${base} is not on main of corekraft/kore.`);
    }
    if (done.code !== 0) {
      throw failed(args, done);
    }
  }

  private allNamed(held: Held, files: ManifestFile[]): void {
    const named = new Set(
      files.flatMap((file) =>
        "deleted" in file ? [] : [`files/${file.path}`],
      ),
    );
    for (const path of held.keys()) {
      if (path !== "manifest.json" && !named.has(path)) {
        throw refusal(
          `The commit holds \`${path}\`, which manifest.json does not name.`,
        );
      }
    }
  }

  private async entry(
    base: string,
    held: Held,
    file: ManifestFile,
  ): Promise<Entry> {
    const { path } = file;
    if ("deleted" in file) {
      const before = await this.listed(["-z", base, "--", path]);
      if (before.get(path)?.type !== "blob") {
        throw refusal(
          `manifest.json deletes \`${path}\`, which is no file of the base.`,
        );
      }
      return file;
    }
    const found = held.get(`files/${path}`);
    if (found === undefined) {
      throw refusal(`The commit does not hold \`${path}\`.`);
    }
    if (found.mode !== file.mode) {
      throw refusal(
        `\`${path}\` has a mode other than the one of the manifest.`,
      );
    }
    const raw = await this.git(["cat-file", "blob", found.blob], {
      binary: true,
    });
    const content = Buffer.from(raw, "base64");
    const digest = createHash("sha256").update(content).digest("hex");
    if (digest !== file.sha256) {
      throw refusal(`\`${path}\` differs from its digest in manifest.json.`);
    }
    await this.clean(`\`${path}\``, content.toString());
    return { path, mode: found.mode, blob: found.blob };
  }
}
