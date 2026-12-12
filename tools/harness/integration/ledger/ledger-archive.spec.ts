import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  Ledger,
  archiveName,
  archiveTools,
  restoreArchive,
} from "../../src/ledger/index.js";
import {
  nodeArchiveFiles,
  nodeFileSystem,
  systemClock,
  systemIds,
} from "../../src/runtime/index.js";

const deps = {
  fs: nodeFileSystem,
  clock: systemClock,
  files: nodeArchiveFiles,
};

const event = (id: string, kind: string, occurredAt: string) =>
  JSON.stringify({
    schema: 1,
    id,
    source: "claude",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    session: "s1",
    ...(kind.startsWith("tool.") ? { tool: "Bash" } : {}),
    ...(kind === "tool.end" ? { outcome: "success" } : {}),
  });

const LINES = [
  event("a", "session.start", "2026-11-01T00:00:00.000Z"),
  event("b", "tool.start", "2026-11-02T00:00:00.000Z"),
  event("c", "session.start", "2026-11-03T00:00:00.000Z"),
  event("d", "tool.end", "2026-11-04T00:00:00.000Z"),
  event("e", "tool.start", "2026-11-26T00:00:00.000Z"),
  event("f", "tool.end", "2026-11-30T00:00:00.000Z"),
  "not json",
];

let dir: string;
let ledgerPath: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "ledger-archive-"));
  ledgerPath = join(dir, ".kore", "state", "ledger.jsonl");
  await mkdir(join(dir, ".kore", "state"), { recursive: true });
  await writeFile(ledgerPath, `${LINES.join("\n")}\n`);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("archiving and restoring a real ledger file gives back the same events in order", () => {
  it("lists the same events after archiving, in a gzip file, and after restoring", async () => {
    const ledger = new Ledger(
      nodeFileSystem,
      systemClock,
      systemIds,
      ledgerPath,
      { archives: nodeArchiveFiles },
    );
    const before = await ledger.list({});

    await archiveTools(deps, ledgerPath, "2026-11-26", { dryRun: false });
    const archive = archiveName(ledgerPath, "2026-11-26");
    expect((await readFile(archive))[0]).toBe(0x1f);
    expect(await ledger.list({})).toEqual(before);

    await restoreArchive(deps, ledgerPath, { dryRun: false });
    expect(await ledger.list({})).toEqual(before);
    const names = await readdir(join(dir, ".kore", "state"));
    expect(
      names.filter((name) => name.startsWith(`${basename(archive)}.restored-`)),
    ).toHaveLength(1);
  });
});
