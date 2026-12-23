import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const scripts = "infra/charts/platform-substrate/files/setup";
const atespace = "agent-runtime";
const policy = {
  bindings: [
    { role: "editor", members: ["user:editor"] },
    { role: "viewer", members: ["user:egress", "user:reader"] },
  ],
};
const template = {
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

const answer = (value: unknown): Reply => ({
  code: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});
const failure = (code: string, detail: string): Reply => ({
  code: 1,
  stdout: "",
  stderr: `Error: rpc error: code = ${code} desc = ${detail}\n`,
});

function substrate() {
  const state = {
    atespaces: new Set<string>(),
    policies: new Map<string, Policy>(),
    templates: new Map<string, unknown>(),
    actors: [] as { metadata: { name: string } }[],
    global: undefined as Policy | undefined,
    broken: new Map<string, Reply>(),
  };
  const files = new Map<string, string>();
  const commands: string[] = [];
  const found = (value: unknown, what: string) =>
    value === undefined
      ? failure("NotFound", `${what} not found`)
      : answer(value);
  const policyOf = (value: Policy | undefined, scope: string): Reply =>
    value === undefined
      ? { code: 0, stdout: "", stderr: `${scope} has no access policy\n` }
      : answer(value);
  const manifest = <T>(path: string) => JSON.parse(files.get(path)!) as T;
  const store = (name: string, path: string, version: number) => {
    const { bindings } = manifest<Policy>(path);
    state.policies.set(name, {
      metadata: { uid: "policy-uid", version: String(version) },
      bindings,
    });
    return answer({});
  };

  const ate = async (args: string[]): Promise<Reply> => {
    const command = args.join(" ");
    commands.push(command);
    const [verb, kind, ...rest] = args;
    const broken = state.broken.get(`${verb} ${kind}`);
    if (broken) return broken;
    if (kind === "access-policy" && rest[0] === "--global") {
      return policyOf(state.global, "global");
    }
    if (verb === "get" && kind === "atespace") {
      return found(
        state.atespaces.has(rest[0]!) ? {} : undefined,
        `atespace ${rest[0]}`,
      );
    }
    if (verb === "create" && kind === "atespace") {
      state.atespaces.add(rest[0]!);
      return answer({});
    }
    if (verb === "get" && kind === "access-policy") {
      return policyOf(state.policies.get(rest[1]!), `atespace "${rest[1]}"`);
    }
    if (verb === "create" && kind === "access-policy") {
      return store(rest[1]!, rest[3]!, 1);
    }
    if (verb === "update" && kind === "access-policy") {
      const stored = state.policies.get(rest[1]!)!.metadata!;
      const sent = manifest<Policy>(rest[3]!).metadata;
      if (sent?.uid !== stored.uid || sent?.version !== stored.version) {
        return failure("Aborted", "version conflict");
      }
      return store(rest[1]!, rest[3]!, Number(stored.version) + 1);
    }
    if (verb === "get" && kind === "actor-template") {
      return found(state.templates.get(rest[0]!), "actor template");
    }
    if (verb === "create" && kind === "actor-template") {
      const made = manifest<typeof template>(rest[1]!);
      state.templates.set(made.metadata.name, made);
      return answer(made);
    }
    if (verb === "get" && kind === "actors") {
      return answer(state.actors.length ? { actors: state.actors } : {});
    }
    return failure("Unimplemented", command);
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

const writes = (commands: string[]) =>
  commands.filter((command) => !command.startsWith("get "));

test("makes the atespace, the access policy and the template of git in an empty Substrate", async () => {
  const server = substrate();

  expect(await server.run()).toEqual([
    "made atespace agent-runtime",
    "made the access policy of atespace agent-runtime",
    "made actor template sandbox-0123456789ab",
  ]);
  expect([...server.state.atespaces]).toEqual([atespace]);
  expect(server.state.policies.get(atespace)!.bindings).toEqual(
    policy.bindings,
  );
  expect([...server.state.templates.values()]).toEqual([template]);
});

test("changes nothing in a second run, also when Substrate lists the members in another order", async () => {
  const server = substrate();
  await server.run();
  server.state.policies.get(atespace)!.bindings = [
    { role: "viewer", members: ["user:reader", "user:egress"] },
    { role: "editor", members: ["user:editor"] },
  ];

  expect(await server.run()).toEqual(["changed nothing"]);
  expect(writes(server.commands)).toEqual([]);
});

test("completes the work that a partial run left", async () => {
  const server = substrate();
  server.state.broken.set(
    "create actor-template",
    failure("Unavailable", "connection refused"),
  );
  await expect(server.run()).rejects.toThrow("connection refused");
  server.state.broken.clear();

  expect(await server.run()).toEqual([
    "made actor template sandbox-0123456789ab",
  ]);
});

test("sets a policy that differs from git back, and writes that in its result", async () => {
  const server = substrate();
  await server.run();
  server.state.policies.get(atespace)!.bindings!.push({
    role: "owner",
    members: ["user:someone"],
  });

  expect(await server.run()).toEqual([
    "set the access policy of atespace agent-runtime back to git",
  ]);
  expect(server.state.policies.get(atespace)!.bindings).toEqual(
    policy.bindings,
  );
});

test("refuses to make a template while the atespace holds a sandbox, and names the sandbox to stop", async () => {
  const server = substrate();
  server.state.actors.push({ metadata: { name: "sandbox-of-a-person" } });

  await expect(server.run()).rejects.toThrow(
    "Atespace agent-runtime holds the sandbox sandbox-of-a-person, and a golden build must not run beside a sandbox. Stop it, then run `kore platform up` again.",
  );
  expect(server.state.templates.size).toBe(0);
});

test("leaves a sandbox alone when the template is there already", async () => {
  const server = substrate();
  await server.run();
  server.state.actors.push({ metadata: { name: "sandbox-of-a-person" } });

  expect(await server.run()).toEqual(["changed nothing"]);
});

test("makes no template while git names no sandbox image, and says so", async () => {
  const server = substrate();

  expect(await server.run({ atespace, policy })).toContain(
    "made no actor template: no sandbox image is named",
  );
  expect(server.state.templates.size).toBe(0);
});

test("refuses a global access policy that names a member, before it writes", async () => {
  const server = substrate();
  server.state.global = {
    bindings: [{ role: "viewer", members: ["user:someone"] }],
  };

  await expect(server.run()).rejects.toThrow(
    "The global access policy names user:someone. Git gives the global policy no member. Remove it, then run `kore platform up` again.",
  );
  expect(writes(server.commands)).toEqual([]);
});

test("sends only reads, creations and the update of the policy, so it suspends, resumes and deletes no actor", async () => {
  const server = substrate();
  await server.run();

  expect(writes(server.commands).map((c) => c.split(" ", 2).join(" "))).toEqual(
    ["create atespace", "create access-policy", "create actor-template"],
  );
});

test("fails with the command and what the program said when a read fails for another reason", async () => {
  const server = substrate();
  server.state.broken.set(
    "get atespace",
    failure("PermissionDenied", "permission denied"),
  );

  await expect(server.run()).rejects.toThrow(
    "kubectl-ate get atespace agent-runtime failed: Error: rpc error: code = PermissionDenied desc = permission denied",
  );
  await expect(server.run()).rejects.toThrow(
    "Check that the pods of ate-api-server are ready and that apiServer.bootstrapOwners names the setup Job. Then run `kore platform up` again.",
  );
});

test("runs kubectl-ate against the Substrate API with the projected token, and reads its answer as JSON", async () => {
  const { client } = await import(
    pathToFileURL(join(await findRoot(), scripts, "client.mjs")).href
  );
  const calls: unknown[] = [];
  const ate = client(
    (
      program: string,
      args: string[],
      done: (error: null, stdout: string, stderr: string) => void,
    ) => {
      calls.push([program, args]);
      done(null, "{}", "");
    },
  );

  expect(await ate(["get", "atespace", "agent-runtime"])).toEqual({
    code: 0,
    stdout: "{}",
    stderr: "",
  });
  expect(calls).toEqual([
    [
      "/tools/kubectl-ate",
      [
        "--endpoint",
        "api.ate-system.svc:443",
        "--token-file",
        "/var/run/secrets/ate/token",
        "get",
        "atespace",
        "agent-runtime",
        "-o",
        "json",
      ],
    ],
  ]);
});

test("reports why kubectl-ate did not start", async () => {
  const { client } = await import(
    pathToFileURL(join(await findRoot(), scripts, "client.mjs")).href
  );
  const ate = client(
    (
      _: string,
      __: string[],
      done: (error: Error, stdout: string, stderr: string) => void,
    ) => done(new Error("spawn /tools/kubectl-ate ENOENT"), "", ""),
  );

  expect(await ate(["get", "atespace", "agent-runtime"])).toEqual({
    code: 1,
    stdout: "",
    stderr: "spawn /tools/kubectl-ate ENOENT",
  });
});
