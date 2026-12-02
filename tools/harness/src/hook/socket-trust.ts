export interface TrustEntry {
  uid: number;
  mode: number;
  dev: number;
  ino: number;
  isDirectory: () => boolean;
  isSocket: () => boolean;
}

export interface TrustFs {
  uid: number;
  lstat: (path: string) => TrustEntry | undefined;
  mkdir: (path: string, mode: number) => void;
}

export type Trust =
  | { kind: "trusted"; entry: TrustEntry }
  | { kind: "absent" }
  | { kind: "refused"; reason: string };

const SHARED_BITS = 0o077;

const SOCKET_PATH_LIMIT = 107;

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

function directoryOf(dir: string, fs: TrustFs): TrustEntry | undefined {
  const found = fs.lstat(dir);
  if (found !== undefined) {
    return found;
  }
  try {
    fs.mkdir(dir, 0o700);
  } catch {}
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
