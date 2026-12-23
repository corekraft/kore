import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { findRoot } from "../../src/config/index.js";

export const scripts = "infra/charts/platform-substrate/files/setup";
export const atespace = "agent-runtime";
export const policy = {
  bindings: [
    { role: "editor", members: ["user:editor"] },
    { role: "viewer", members: ["user:egress", "user:reader"] },
  ],
};
export const template = {
  metadata: { atespace, name: "sandbox-0123456789ab" },
  containers: [{ name: "sandbox", image: "sandbox@sha256:aaaa" }],
};

interface Policy {
  metadata?: { uid?: string; version?: string };
  bindings?: { role: string; members: string[] }[] | undefined;
}

interface Reply {
  code: number;
  stdout: string;
  stderr: string;
}

type Handlers = Record<string, (rest: string[]) => Reply>;

const answer = (value: unknown): Reply => ({
  code: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});
export const failure = (code: string, detail: string): Reply => ({
  code: 1,
  stdout: "",
  stderr: `Error: rpc error: code = ${code} desc = ${detail}\n`,
});

const found = (value: unknown, what: string) =>
  value === undefined
    ? failure("NotFound", `${what} not found`)
    : answer(value);
const policyOf = (value: Policy | undefined, scope: string): Reply =>
  value === undefined
    ? { code: 0, stdout: "", stderr: `${scope} has no access policy\n` }
    : answer(value);

function emptyState() {
  return {
    atespaces: new Set<string>(),
    policies: new Map<string, Policy>(),
    templates: new Map<string, unknown>(),
    actors: [] as { metadata: { name: string } }[],
    global: undefined as Policy | undefined,
    broken: new Map<string, Reply>(),
    afterPolicyRead: undefined as (() => void) | undefined,
  };
}

type State = ReturnType<typeof emptyState>;
type Manifest = <T>(path: string) => T;

function atespaceHandlers(state: State): Handlers {
  return {
    "get atespace": (rest) =>
      found(
        state.atespaces.has(rest[0]!) ? {} : undefined,
        `atespace ${rest[0]}`,
      ),
    "create atespace": (rest) => {
      state.atespaces.add(rest[0]!);
      return answer({});
    },
  };
}

function policyHandlers(state: State, manifest: Manifest): Handlers {
  const store = (name: string, path: string, version: number) => {
    const { bindings } = manifest<Policy>(path);
    state.policies.set(name, {
      metadata: { uid: "policy-uid", version: String(version) },
      bindings,
    });
    return answer({});
  };
  return {
    "get access-policy": (rest) => {
      const reply = policyOf(
        state.policies.get(rest[1]!),
        `atespace "${rest[1]}"`,
      );
      state.afterPolicyRead?.();
      return reply;
    },
    "create access-policy": (rest) => store(rest[1]!, rest[3]!, 1),
    "update access-policy": (rest) => {
      const stored = state.policies.get(rest[1]!)!.metadata!;
      const sent = manifest<Policy>(rest[3]!).metadata;
      if (sent?.uid !== stored.uid || sent?.version !== stored.version) {
        return failure("Aborted", "version conflict");
      }
      return store(rest[1]!, rest[3]!, Number(stored.version) + 1);
    },
  };
}

function templateHandlers(state: State, manifest: Manifest): Handlers {
  return {
    "get actor-template": (rest) =>
      found(state.templates.get(rest[0]!), "actor template"),
    "create actor-template": (rest) => {
      const made = manifest<typeof template>(rest[1]!);
      state.templates.set(made.metadata.name, made);
      return answer(made);
    },
    "get actors": () =>
      answer(state.actors.length ? { actors: state.actors } : {}),
  };
}

export function substrate() {
  const state = emptyState();
  const files = new Map<string, string>();
  const commands: string[] = [];
  const manifest = <T>(path: string) => JSON.parse(files.get(path)!) as T;
  const handlers: Handlers = {
    ...atespaceHandlers(state),
    ...policyHandlers(state, manifest),
    ...templateHandlers(state, manifest),
  };

  const ate = async (args: string[]): Promise<Reply> => {
    const command = args.join(" ");
    commands.push(command);
    const [verb, kind, ...rest] = args;
    const broken = state.broken.get(`${verb} ${kind}`);
    if (broken) {
      return broken;
    }
    if (kind === "access-policy" && rest[0] === "--global") {
      return policyOf(state.global, "global");
    }
    const handler = handlers[`${verb} ${kind}`];
    return handler ? handler(rest) : failure("Unimplemented", command);
  };

  const write = async (name: string, content: string) => {
    files.set(`/work/${name}`, content);
    return `/work/${name}`;
  };

  async function run(wanted: object = { atespace, policy, template }) {
    const root = await findRoot();
    const script = await import(
      pathToFileURL(join(root, scripts, "setup.mjs")).href
    );
    const lines: string[] = [];
    commands.length = 0;
    await script.setUp({
      ate,
      write,
      log: (line: string) => lines.push(line),
      ...wanted,
    });
    return lines;
  }

  return { state, commands, run };
}
