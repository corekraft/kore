import { describe, expect, test, vi } from "vitest";
import { decideDeliveryPass } from "../app-release/index.js";
import { main } from "./cli.js";
import { COMMANDS } from "./commands.js";
import { usage } from "./usage.js";

vi.mock("../app-release/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../app-release/index.js")>()),
  decideDeliveryPass: vi.fn(),
}));

const effects = vi.hoisted(() => {
  const processes: string[] = [];
  const writes: string[] = [];
  const refuse =
    (list: string[], kind: string) =>
    (...args: unknown[]) => {
      list.push(`${kind} ${args.slice(0, 2).map(String).join(" ")}`);
      throw new Error(`${kind} is faked in this test: nothing ran`);
    };
  return { processes, writes, refuse };
});

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  const spawn = effects.refuse(effects.processes, "spawn");
  const execFile = effects.refuse(effects.processes, "execFile");
  return {
    ...actual,
    spawn,
    execFile,
    spawnSync: effects.refuse(effects.processes, "spawnSync"),
    execFileSync: effects.refuse(effects.processes, "execFileSync"),
  };
});

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  const write = (name: string) => effects.refuse(effects.writes, name);
  return {
    ...actual,
    writeFile: write("writeFile"),
    appendFile: write("appendFile"),
    mkdir: write("mkdir"),
    rm: write("rm"),
    rename: write("rename"),
    unlink: write("unlink"),
    rmdir: write("rmdir"),
    copyFile: write("copyFile"),
    chmod: write("chmod"),
    symlink: write("symlink"),
    truncate: write("truncate"),
    open: (...args: Parameters<typeof actual.open>) => {
      const flags = typeof args[1] === "string" ? args[1] : "r";
      return /[wa+]/.test(flags)
        ? effects.refuse(effects.writes, "open")(...args)
        : actual.open(...args);
    },
  };
});

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const write = (name: string) => effects.refuse(effects.writes, name);
  return {
    ...actual,
    writeFileSync: write("writeFileSync"),
    appendFileSync: write("appendFileSync"),
    mkdirSync: write("mkdirSync"),
    rmSync: write("rmSync"),
    renameSync: write("renameSync"),
    unlinkSync: write("unlinkSync"),
    copyFileSync: write("copyFileSync"),
    chmodSync: write("chmodSync"),
    rmdirSync: write("rmdirSync"),
  };
});

const helpFlags = ["--help", "-h"];
const confirmingFlags = ["--environment", "local", "--yes"];

function documentedActions(command: string): string[] {
  const prefix = `  kore ${command} `;
  const actions = new Set<string>(COMMANDS.get(command)?.mutations ?? []);
  for (const line of usage.split("\n")) {
    if (!line.startsWith(prefix)) {
      continue;
    }
    const token = line.slice(prefix.length).split(" ")[0] ?? "";
    if (/^[a-z][a-z-]*(\|[a-z][a-z-]*)*$/.test(token)) {
      for (const action of token.split("|")) {
        actions.add(action);
      }
    }
  }
  return [...actions];
}

function walk(): { label: string; command?: string; argv: string[] }[] {
  const cases: { label: string; command?: string; argv: string[] }[] = [
    { label: "the top level", argv: [] },
  ];
  for (const command of COMMANDS.keys()) {
    const shapes: string[][] = [[command]];
    for (const action of documentedActions(command)) {
      shapes.push([command, action]);
      shapes.push([command, action, ...confirmingFlags]);
    }
    shapes.push([command, ...confirmingFlags]);
    for (const shape of shapes) {
      cases.push({ label: shape.join(" "), command, argv: shape });
    }
  }
  return cases;
}

const walked = walk().flatMap((item) =>
  helpFlags.map((flag) => ({
    label: `${item.label} ${flag}`,
    command: item.command,
    argv: [...item.argv, flag],
  })),
);

const named = [
  {
    label: "dns install --yes --help",
    command: "dns",
    argv: ["dns", "install", "--yes", "--help"],
  },
  {
    label: "dns install --yes -h",
    command: "dns",
    argv: ["dns", "install", "--yes", "-h"],
  },
  { label: "the top level -h", argv: ["-h"] },
];

const cases = [...walked, ...named];

test("kore delivery-pass with --help or -h prints its usage and runs no pass", async () => {
  vi.mocked(decideDeliveryPass).mockClear();
  const printed: string[] = [];
  vi.spyOn(console, "log").mockImplementation((text?: unknown) => {
    printed.push(String(text));
  });

  for (const flag of ["--help", "-h"]) {
    expect(await main(["delivery-pass", flag])).toBe(0);
  }

  expect(printed.join("\n")).toContain("  kore delivery-pass ");
  expect(decideDeliveryPass).not.toHaveBeenCalled();
});

describe("kore help", () => {
  test.each(cases)(
    "prints the help of $label, runs no process and writes no file",
    async ({ argv, command }) => {
      effects.processes.length = 0;
      effects.writes.length = 0;
      const printed: string[] = [];
      vi.spyOn(console, "log").mockImplementation((text?: unknown) => {
        printed.push(String(text));
      });

      const outcome = await main(argv).then(
        (code) => ({ code }),
        (error: Error) => ({ error: error.message }),
      );

      expect(outcome).toEqual({ code: 0 });
      expect(effects.processes).toEqual([]);
      expect(effects.writes).toEqual([]);
      if (command === undefined) {
        expect(printed).toEqual([usage]);
      } else {
        expect(printed.join("\n")).toContain(`  kore ${command} `);
      }
    },
  );
});
