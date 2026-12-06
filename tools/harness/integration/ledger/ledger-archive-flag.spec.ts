import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { Ledger, type LedgerEvent } from "../../src/ledger/index.js";
import {
  nodeFileSystem,
  type CliDeps,
  type FileSystem,
} from "../../src/runtime/index.js";
import { OVERLAY, overlay } from "../../src/testing/index.js";
import { MIXED, fakeClock, fakeIds } from "./ledger-archive-support.js";

const CUTOFF = "2026-11-26";
const ALL_IDS = ["a", "b", "c", "d", "e", "f"];

let root: string;
let ledgerPath: string;
let overlayPath: string;
let writes: string[];

function tree(): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else {
        files[relative(root, path)] = readFileSync(path).toString("base64");
      }
    }
  };
  walk(root);
  return files;
}

function recording(): FileSystem {
  const note = (path: string) => writes.push(relative(root, path));
  return {
    ...nodeFileSystem,
    createFile: (path, text) => {
      note(path);
      return nodeFileSystem.createFile(path, text);
    },
    writeFile: (path, text) => {
      note(path);
      return nodeFileSystem.writeFile(path, text);
    },
    appendFile: (path, text) => {
      note(path);
      return nodeFileSystem.appendFile(path, text);
    },
    remove: (path) => {
      note(path);
      return nodeFileSystem.remove(path);
    },
  };
}

async function runCommand(
  name: "archive" | "restore",
  options: Record<string, string | boolean>,
  operand?: string,
) {
  const out: string[] = [];
  const err: string[] = [];
  const deps = {
    runner: { run: () => Promise.reject(new Error("no process runs")) },
    clock: fakeClock(),
    fs: recording(),
    root: () => Promise.resolve(root),
    ids: fakeIds(),
    env: {},
    cwd: root,
    stdin: () => Promise.resolve(""),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  const argv = [
    "ledger",
    name,
    ...(operand === undefined ? [] : [operand]),
    ...(options["dry-run"] === true ? ["--dry-run"] : []),
    "--ledger",
    ledgerPath,
  ];
  const code = await run(argv, deps);
  return { code, out: out.join(""), err: err.join("") };
}

function setFlag(on: boolean): void {
  writeFileSync(overlayPath, overlay({ "ledger-archive": on }));
}

async function listedIds(): Promise<string[]> {
  const ledger = new Ledger(nodeFileSystem, fakeClock(), fakeIds(), ledgerPath);
  const { events } = await ledger.list({});
  return events.map((event: LedgerEvent) => event.id);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "kore-ledger-archive-flag-"));
  ledgerPath = join(root, ".kore/state/ledger.jsonl");
  overlayPath = join(root, OVERLAY);
  mkdirSync(join(root, ".kore/state"), { recursive: true });
  mkdirSync(join(root, "infra/environments/local"), { recursive: true });
  writeFileSync(ledgerPath, `${MIXED.join("\n")}\n`);
  writes = [];
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("a real archive run needs the ledger-archive flag on", () => {
  it("refuses with the flag off, says how to turn it on, and changes nothing on disk", async () => {
    setFlag(false);
    const before = tree();
    const { code, err } = await runCommand("archive", {}, CUTOFF);
    expect(code).toBe(1);
    expect(err).toBe(
      "A real archive run is refused: the ledger-archive flag is off. The owner turns it on with `harness flag activate ledger-archive --environment local`, once a verification outcome is recorded for the flag or the owner waives it; then rerun. A dry run (--dry-run) and harness ledger restore work with the flag off.\n",
    );
    expect(tree()).toEqual(before);
  });

  it("archives with the flag on, and the ledger still reads every event in order", async () => {
    setFlag(true);
    const { code, out } = await runCommand("archive", {}, CUTOFF);
    expect(code).toBe(0);
    expect(out).toContain("archived 2 tool event(s) older than 2026-11-26");
    expect(await listedIds()).toEqual(ALL_IDS);
  });
});

describe("a dry run works with the flag off and writes nothing", () => {
  it.each([false, true])(
    "reports what would move, writes only its own archive lock, and leaves the folder as it was (flag on: %s)",
    async (on) => {
      setFlag(on);
      const before = tree();
      const { code, out } = await runCommand(
        "archive",
        { "dry-run": true },
        CUTOFF,
      );
      expect(code).toBe(0);
      expect(out).toContain("dry run: would archive 2 tool event(s)");
      expect(out).toContain("Nothing was written.");
      expect(writes).toEqual([
        ".kore/state/ledger.jsonl.archiving",
        ".kore/state/ledger.jsonl.archiving",
      ]);
      expect(tree()).toEqual(before);
    },
  );
});

describe("restore and reading an existing archive work whatever the flag says", () => {
  it.each([true, false])(
    "restores an archive made with the flag on, with the flag set to %s, and every read returns the same events in order",
    async (restoredWith) => {
      setFlag(true);
      await runCommand("archive", {}, CUTOFF);
      setFlag(restoredWith);
      expect(await listedIds()).toEqual(ALL_IDS);

      const { code, out } = await runCommand("restore", {});
      expect(code).toBe(0);
      expect(out).toContain("restored 2 archived event(s)");
      expect(await listedIds()).toEqual(ALL_IDS);
    },
  );
});

describe("recording and reading with no archive file behave as on main", () => {
  it.each([false, true])(
    "appends one event line and nothing else, and reads it back (flag on: %s)",
    async (on) => {
      setFlag(on);
      const before = readFileSync(ledgerPath, "utf8");
      const ledger = new Ledger(
        nodeFileSystem,
        fakeClock(),
        fakeIds(),
        ledgerPath,
      );
      const result = await ledger.record({
        source: "claude",
        kind: "session.start",
        occurredAt: "2026-12-01T00:00:00.000Z",
        session: "s1",
      });
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(readFileSync(ledgerPath, "utf8")).toBe(
        `${before}${JSON.stringify(result.event)}\n`,
      );
      expect(readdirSync(join(root, ".kore/state"))).toEqual(["ledger.jsonl"]);
      expect(await listedIds()).toEqual([...ALL_IDS, "gen"]);
    },
  );
});
