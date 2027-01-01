import { execFileSync, spawnSync } from "node:child_process";

function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !name.startsWith("GIT_")) {
      env[name] = value;
    }
  }
  return env;
}

function hasCommit(root: string, commit: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", commit], {
      cwd: root,
      stdio: "ignore",
      env: cleanGitEnv(),
    });
    return true;
  } catch {
    return false;
  }
}

function isShallowRepository(root: string): boolean {
  return (
    execFileSync("git", ["rev-parse", "--is-shallow-repository"], {
      cwd: root,
      encoding: "utf8",
      env: cleanGitEnv(),
    }).trim() === "true"
  );
}

export type FetchOutcome = { ok: boolean; text: string };

export type FetchHistoryDependencies = {
  isShallow: (root: string) => boolean;
  hasCommit: (root: string, commit: string) => boolean;
  fetch: (root: string, commit: string, shallow: boolean) => FetchOutcome;
  wait: (milliseconds: number) => void;
};

const fetchAttempts = 5;
const fetchRetryDelayMilliseconds = 2000;

function fetchGitCommit(
  root: string,
  commit: string,
  shallow: boolean,
): FetchOutcome {
  const fetchArgs = [
    "fetch",
    ...(shallow ? ["--unshallow"] : []),
    "--no-tags",
    "--filter=blob:none",
    "origin",
    commit,
  ];
  const fetched = spawnSync("git", fetchArgs, {
    cwd: root,
    env: cleanGitEnv(),
  });
  return {
    ok: fetched.status === 0,
    text: String(fetched.stderr ?? "").trim(),
  };
}

const realDependencies: FetchHistoryDependencies = {
  isShallow: isShallowRepository,
  hasCommit,
  fetch: fetchGitCommit,
  wait: (milliseconds) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  },
};

export function fetchCommitHistory(
  root: string,
  commit: string,
  deps: FetchHistoryDependencies = realDependencies,
): void {
  let lastText = "";
  let lastShallow = false;
  for (let attempt = 1; attempt <= fetchAttempts; attempt += 1) {
    const shallow = deps.isShallow(root);
    if (!shallow && deps.hasCommit(root, commit)) {
      return;
    }
    lastShallow = shallow;
    const outcome = deps.fetch(root, commit, shallow);
    lastText = outcome.text;
    if (!deps.isShallow(root) && deps.hasCommit(root, commit)) {
      return;
    }
    if (attempt < fetchAttempts) {
      deps.wait(fetchRetryDelayMilliseconds);
    }
  }
  const fetchArgs = [
    "fetch",
    ...(lastShallow ? ["--unshallow"] : []),
    "--no-tags",
    "--filter=blob:none",
    "origin",
    commit,
  ];
  throw new Error(
    `Fetching the history of commit ${commit} from origin did not complete: ${lastText}. Run \`git ${fetchArgs.join(" ")}\` in ${root}, then rerun this spec.`,
  );
}
