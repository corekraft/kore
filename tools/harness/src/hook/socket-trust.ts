// Where the hook socket lives and whether the client may trust it (#2354). The client sends a server each
// call's environment and takes its reply as the guard's verdict, so it connects only to a socket this user owns,
// in a directory only this user can open. Anything else is refused, and the call runs the bundle: the guard
// fails closed. The file system is passed in, so specs fake it.

/** The parts of an lstat entry the check reads; the real fs.Stats satisfies it. */
export interface TrustEntry {
  uid: number;
  mode: number;
  /** The device and inode: together they name one file, so a socket replaced at the same path differs. */
  dev: number;
  ino: number;
  isDirectory: () => boolean;
  isSocket: () => boolean;
}

export interface TrustFs {
  /** This user's id. */
  uid: number;
  /** The path's own entry, never a link's target; undefined when the path is absent. */
  lstat: (path: string) => TrustEntry | undefined;
  /** Creates one directory with the mode given. */
  mkdir: (path: string, mode: number) => void;
}

/**
 * Trusted: ask the server; the entry is the socket as probed, so a later removal can check it is the same file.
 * Absent: the directory is trusted and holds no socket, so a server may start.
 */
export type Trust =
  | { kind: "trusted"; entry: TrustEntry }
  | { kind: "absent" }
  | { kind: "refused"; reason: string };

/** Group and other permission bits: a trusted directory has none. */
const SHARED_BITS = 0o077;

/** The longest path a Unix socket address holds on Linux: 108 bytes with its terminating NUL. */
const SOCKET_PATH_LIMIT = 107;

/** The user's runtime directory when it is an absolute path (systemd makes it 0700), else a per-user one in tmp. */
export function socketDirFor(
  runtimeDir: string | undefined,
  uid: number,
  tmpdir: string,
): string {
  if (runtimeDir !== undefined && runtimeDir.startsWith("/")) {
    return `${runtimeDir.replace(/\/+$/, "")}/kore-hook`;
  }
  return `${tmpdir.replace(/\/+$/, "")}/kore-hook-${uid}`;
}

/** The directory's entry, created with mode 0700 when absent; a failed create may mean another call made it. */
function directoryOf(dir: string, fs: TrustFs): TrustEntry | undefined {
  const found = fs.lstat(dir);
  if (found !== undefined) {
    return found;
  }
  try {
    fs.mkdir(dir, 0o700);
  } catch {
    // Another call may have made it first; the lstat below decides.
  }
  return fs.lstat(dir);
}

const ownDirectory = (entry: TrustEntry | undefined, uid: number): boolean =>
  entry !== undefined &&
  entry.isDirectory() &&
  entry.uid === uid &&
  (entry.mode & SHARED_BITS) === 0;

function check(dir: string, socket: string, fs: TrustFs): Trust {
  if (new TextEncoder().encode(socket).length > SOCKET_PATH_LIMIT) {
    return {
      kind: "refused",
      reason: `${socket} is longer than the ${SOCKET_PATH_LIMIT} bytes a Unix socket path may hold`,
    };
  }
  if (!ownDirectory(directoryOf(dir, fs), fs.uid)) {
    return {
      kind: "refused",
      reason: `${dir} is not a directory only user ${fs.uid} can open`,
    };
  }
  const entry = fs.lstat(socket);
  if (entry === undefined) {
    return { kind: "absent" };
  }
  if (!entry.isSocket() || entry.uid !== fs.uid) {
    return {
      kind: "refused",
      reason: `${socket} is not a socket user ${fs.uid} owns`,
    };
  }
  return { kind: "trusted", entry };
}

/** Whether the client may connect to the socket; a path it cannot read is refused. */
export function trustSocket(dir: string, socket: string, fs: TrustFs): Trust {
  try {
    return check(dir, socket, fs);
  } catch (error) {
    return {
      kind: "refused",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
