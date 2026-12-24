import { describe, expect, it } from "vitest";
import { processTable } from "./process-table.js";

const NAMES = ["KORE_ROLE", "KORE_AGENT"];
const STATUS = "Name:\tclaude\nUmask:\t0022\nPPid:\t12\nUid:\t1001\n";
const FIX =
  "Remove the cause of that error, such as too many open files, then rerun the command.";

const failure = (code: string) =>
  Object.assign(new Error(`${code}: boom`), { code });

function sources(
  platform: NodeJS.Platform,
  files: Record<string, string> = {},
  code = "EACCES",
) {
  const read = (path: string) =>
    files[path] === undefined
      ? Promise.reject(failure(code))
      : Promise.resolve(files[path]);
  return {
    table: processTable({
      platform,
      pid: 40,
      readFile: read,
      readlink: read,
    }),
  };
}

const environ = (...entries: string[]) => `${entries.join("\0")}\0`;

describe("the process table on Linux", () => {
  it("gives the parent, name and program of a process", async () => {
    const { table } = sources("linux", {
      "/proc/30/status": STATUS,
      "/proc/30/exe": "/opt/claude",
    });

    expect(table.pid).toBe(40);
    expect(await table.entry(30)).toEqual({
      parent: 12,
      name: "claude",
      program: "/opt/claude",
    });
  });

  it("gives the entry without a program when the program cannot be read", async () => {
    const { table } = sources("linux", { "/proc/30/status": STATUS });

    expect(await table.entry(30)).toEqual({
      parent: 12,
      name: "claude",
      program: undefined,
    });
  });

  it("gives no entry for a process it cannot read", async () => {
    const { table } = sources("linux", { "/proc/31/status": "Name:\tx\n" });

    expect(await table.entry(30)).toBeUndefined();
    expect(await table.entry(31)).toBeUndefined();
  });

  it("gives only the named values of the start environment", async () => {
    const { table } = sources("linux", {
      "/proc/30/environ": environ(
        "HOME=/home/a",
        "KORE_ROLE=judge",
        "OTHER=KORE_AGENT=no",
        "KORE_AGENT=judge-a",
      ),
    });

    expect(await table.startValues(30, NAMES)).toEqual(
      new Map([
        ["KORE_ROLE", "judge"],
        ["KORE_AGENT", "judge-a"],
      ]),
    );
  });

  it.each([
    ["cannot be read", {}],
    ["is empty", { "/proc/30/environ": "" }],
    [
      "names a variable twice",
      { "/proc/30/environ": environ("KORE_ROLE=judge", "KORE_ROLE=writer") },
    ],
  ])("gives nothing when the start environment %s", async (_case, files) => {
    const { table } = sources("linux", files);

    expect(await table.startValues(30, NAMES)).toBeUndefined();
  });
});

describe("the process table on Linux when a read fails", () => {
  it.each(["ENOENT", "ESRCH", "EACCES", "EPERM"])(
    "gives nothing for a process that ended or is not readable, as %s says",
    async (code) => {
      const { table } = sources("linux", {}, code);

      expect(await table.entry(30)).toBeUndefined();
      expect(await table.startValues(30, NAMES)).toBeUndefined();
    },
  );

  it.each([
    ["status", {}],
    ["exe", { "/proc/30/status": STATUS }],
  ])(
    "passes on another error reading the %s file, with its cause and the fix",
    async (file, files) => {
      const { table } = sources("linux", files, "EMFILE");

      await expect(table.entry(30)).rejects.toThrow(
        `Reading /proc/30/${file} failed: EMFILE: boom. ${FIX}`,
      );
    },
  );

  it("passes on another error reading the start environment, and keeps it as the cause", async () => {
    const { table } = sources("linux", {}, "EMFILE");

    await expect(table.startValues(30, NAMES)).rejects.toMatchObject({
      message: `Reading /proc/30/environ failed: EMFILE: boom. ${FIX}`,
      cause: { code: "EMFILE" },
    });
  });
});

describe("the process table on a platform other than Linux", () => {
  it.each(["darwin", "win32"] as const)(
    "gives no entry and no values on %s",
    async (platform) => {
      const { table } = sources(platform, {
        "/proc/30/status": STATUS,
        "/proc/30/environ": environ("KORE_ROLE=judge"),
      });

      expect(await table.entry(30)).toBeUndefined();
      expect(await table.startValues(30, NAMES)).toBeUndefined();
    },
  );
});
