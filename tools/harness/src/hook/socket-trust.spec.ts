// Where the hook socket lives and whether the client may trust it (#2354): a directory only this user can open,
// and a socket this user owns. The file system is a fake (ADR 0098).
import { describe, expect, it, vi } from "vitest";
import {
  socketDirFor,
  trustSocket,
  type TrustEntry,
  type TrustFs,
} from "./socket-trust.js";

const UID = 1001;
const DIR = "/run/user/1001/kore-hook";
const SOCKET = `${DIR}/kore-hook-abc.sock`;

function entry(
  kind: "directory" | "socket" | "file" | "symlink",
  overrides: Partial<{ uid: number; mode: number; ino: number }> = {},
): TrustEntry {
  return {
    uid: overrides.uid ?? UID,
    mode: overrides.mode ?? (kind === "directory" ? 0o40700 : 0o140755),
    dev: 7,
    ino: overrides.ino ?? 42,
    isDirectory: () => kind === "directory",
    isSocket: () => kind === "socket",
  };
}

/** A fake file system: each path's lstat entry, or undefined when the path is absent. */
function fsWith(
  entries: Record<string, TrustEntry | undefined>,
  overrides: Partial<TrustFs> = {},
): TrustFs {
  return {
    uid: UID,
    lstat: vi.fn((path: string) => entries[path]),
    mkdir: vi.fn(),
    ...overrides,
  };
}

describe("the directory the hook socket lives in", () => {
  it("is a kore-hook directory in the user's runtime directory when there is one", () => {
    expect(socketDirFor("/run/user/1001/", UID, "/tmp")).toBe(
      "/run/user/1001/kore-hook",
    );
  });

  it("is a per-user directory in the temporary directory when there is no runtime directory", () => {
    expect(socketDirFor(undefined, UID, "/tmp/")).toBe("/tmp/kore-hook-1001");
    expect(socketDirFor("", UID, "/tmp")).toBe("/tmp/kore-hook-1001");
  });

  it("ignores a runtime directory that is not an absolute path", () => {
    expect(socketDirFor("run/user", UID, "/tmp")).toBe("/tmp/kore-hook-1001");
  });
});

describe("a socket the client may trust", () => {
  it("is a socket this user owns, in a directory only this user can open, returned with the entry it probed", () => {
    const socket = entry("socket", { ino: 99 });
    const fs = fsWith({ [DIR]: entry("directory"), [SOCKET]: socket });
    expect(trustSocket(DIR, SOCKET, fs)).toEqual({
      kind: "trusted",
      entry: socket,
    });
    expect(fs.mkdir).not.toHaveBeenCalled();
  });

  it("is absent when the trusted directory holds no socket, so a server may start", () => {
    const fs = fsWith({ [DIR]: entry("directory") });
    expect(trustSocket(DIR, SOCKET, fs)).toEqual({ kind: "absent" });
  });

  it("creates a missing directory with mode 0700, then checks what was made", () => {
    let made = false;
    const fs = fsWith(
      {},
      {
        lstat: vi.fn((path: string) =>
          made && path === DIR ? entry("directory") : undefined,
        ),
        mkdir: vi.fn(() => {
          made = true;
        }),
      },
    );
    expect(trustSocket(DIR, SOCKET, fs)).toEqual({ kind: "absent" });
    expect(fs.mkdir).toHaveBeenCalledWith(DIR, 0o700);
  });

  it("checks the directory another call made first, when its own mkdir fails", () => {
    let calls = 0;
    const fs = fsWith(
      {},
      {
        lstat: vi.fn((path: string) => {
          calls += 1;
          return path === DIR && calls > 1 ? entry("directory") : undefined;
        }),
        mkdir: vi.fn(() => {
          throw Object.assign(new Error("exists"), { code: "EEXIST" });
        }),
      },
    );
    expect(trustSocket(DIR, SOCKET, fs)).toEqual({ kind: "absent" });
  });
});

describe("a directory the client refuses, and so runs the bundle", () => {
  const refused = (fs: TrustFs) => trustSocket(DIR, SOCKET, fs).kind;

  it("refuses a directory it can neither find nor create", () => {
    const fs = fsWith(
      {},
      {
        mkdir: vi.fn(() => {
          throw Object.assign(new Error("denied"), { code: "EACCES" });
        }),
      },
    );
    expect(refused(fs)).toBe("refused");
  });

  it("refuses a directory another user owns", () => {
    const fs = fsWith({
      [DIR]: entry("directory", { uid: 0 }),
      [SOCKET]: entry("socket"),
    });
    expect(refused(fs)).toBe("refused");
  });

  it("refuses a directory its group can open", () => {
    const fs = fsWith({
      [DIR]: entry("directory", { mode: 0o40750 }),
      [SOCKET]: entry("socket"),
    });
    expect(refused(fs)).toBe("refused");
  });

  it("refuses a directory anyone can open, as the shared temporary directory is", () => {
    const fs = fsWith({
      [DIR]: entry("directory", { mode: 0o41777 }),
      [SOCKET]: entry("socket"),
    });
    expect(refused(fs)).toBe("refused");
  });

  it("refuses a symbolic link in place of the directory", () => {
    const fs = fsWith({ [DIR]: entry("symlink"), [SOCKET]: entry("socket") });
    expect(refused(fs)).toBe("refused");
  });
});

describe("a socket the client refuses, and so runs the bundle", () => {
  const refused = (fs: TrustFs) => trustSocket(DIR, SOCKET, fs).kind;

  it("refuses a socket another user owns", () => {
    const fs = fsWith({
      [DIR]: entry("directory"),
      [SOCKET]: entry("socket", { uid: 0 }),
    });
    expect(refused(fs)).toBe("refused");
  });

  it("refuses a path that is not a socket", () => {
    const fs = fsWith({ [DIR]: entry("directory"), [SOCKET]: entry("file") });
    expect(refused(fs)).toBe("refused");
  });

  it("refuses a socket path longer than a Unix socket address holds, so no server is started that cannot listen", () => {
    const long = `${DIR}/${"a".repeat(108 - DIR.length - 1)}`;
    const fs = fsWith({ [DIR]: entry("directory") });
    expect(trustSocket(DIR, long, fs)).toEqual({
      kind: "refused",
      reason: `${long} is longer than the 107 bytes a Unix socket path may hold`,
    });
    expect(fs.lstat).not.toHaveBeenCalled();
  });

  it("refuses when a path cannot be read", () => {
    const fs = fsWith(
      {},
      {
        lstat: vi.fn(() => {
          throw Object.assign(new Error("denied"), { code: "EACCES" });
        }),
      },
    );
    expect(refused(fs)).toBe("refused");
  });

  it("names why it refused", () => {
    const fs = fsWith({
      [DIR]: entry("directory", { uid: 0 }),
      [SOCKET]: entry("socket"),
    });
    expect(trustSocket(DIR, SOCKET, fs)).toEqual({
      kind: "refused",
      reason: `${DIR} is not a directory only user ${UID} can open`,
    });
  });
});
