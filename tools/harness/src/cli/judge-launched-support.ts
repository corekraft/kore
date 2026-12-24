import type { FileSystem, ProcessTable } from "../runtime/index.js";

const ROOT = "/repo";
const AT = "2026-01-02T03:04:05.000Z";
const SESSION = { KORE_ROLE: "judge", KORE_AGENT: "judge-test" };

const LAUNCH = {
  schema: 1,
  id: "launch-1",
  recordedAt: AT,
  source: "terminal",
  kind: "session.launch",
  occurredAt: AT,
  pane: "p1",
  agent: SESSION.KORE_AGENT,
  role: SESSION.KORE_ROLE,
  tier: "claude-sonnet-5-6",
};

const FILES = new Map([
  [
    `${ROOT}/infra/environments/local/environment.yaml`,
    JSON.stringify({ features: { "judge-role-check": true } }),
  ],
  [`${ROOT}/.kore/state/ledger.jsonl`, JSON.stringify(LAUNCH)],
]);

const absent = () =>
  Promise.reject(Object.assign(new Error("absent"), { code: "ENOENT" }));

const read = (path: string) => {
  const content = FILES.get(path);
  return content === undefined ? absent() : Promise.resolve(content);
};

const checkout = {
  isDirectory: async (path: string) => path === `${ROOT}/.git`,
  exists: async (path: string) => FILES.has(path),
  readdir: (path: string) =>
    path === `${ROOT}/infra/environments`
      ? Promise.resolve(["local"])
      : absent(),
  readFile: read,
  async *readLines(path: string) {
    yield await read(path);
  },
} as unknown as FileSystem;

const processes: ProcessTable = {
  pid: 1,
  entry: async (pid) =>
    pid === 1
      ? { parent: 2, name: "node", program: "node" }
      : { parent: 0, name: "claude", program: "claude" },
  startValues: async () => new Map(Object.entries(SESSION)),
};

export function launchedJudge() {
  return { cwd: ROOT, fs: checkout, processes };
}
