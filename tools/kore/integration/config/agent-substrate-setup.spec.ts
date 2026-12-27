import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  atespace,
  failure,
  policy,
  scripts,
  substrate,
  template,
} from "./agent-substrate-setup-support.js";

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

test("keeps a newer access policy that somebody writes between the read and the update", async () => {
  const server = substrate();
  await server.run();
  server.state.policies.get(atespace)!.bindings = [];
  const newer = {
    metadata: { uid: "policy-uid", version: "2" },
    bindings: [{ role: "viewer", members: ["user:someone"] }],
  };
  server.state.afterPolicyRead = () =>
    server.state.policies.set(atespace, newer);

  await expect(server.run()).rejects.toThrow("version conflict");
  expect(server.state.policies.get(atespace)).toBe(newer);
});

test("refuses to make a template while the atespace holds a sandbox, and names the sandbox and the step that deletes it", async () => {
  const server = substrate();
  server.state.actors.push({ metadata: { name: "sandbox-of-a-person" } });

  await expect(server.run()).rejects.toThrow(
    'Atespace agent-runtime holds the sandbox sandbox-of-a-person, and a golden build must not run beside a sandbox. A stop does not remove a sandbox from this list. Delete each one only as the step of the image change that lists and deletes each agent sandbox says, after its recorded decision. That step is in the record "Kore installs Agent Substrate from unchanged copies of its upstream files" (docs/domains/agent-runtime/decisions/0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md). Then run `kore platform up --environment <environment>` again.',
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
    'The global access policy names user:someone. Git gives the global policy no member. Stop and ask agent-runtime for the command that removes it, which the issue "A person reads every agent sandbox of an environment, read only" tracks (https://github.com/corekraft/kore/issues/8952). Then run `kore platform up --environment <environment>` again, with agent-runtime.sandbox-api off.',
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
    "Check that the pods of ate-api-server are ready and that apiServer.bootstrapOwners names the setup Job. Then run `kore platform up --environment <environment>` again, with agent-runtime.sandbox-api off. To stop instead, take the setup account out of apiServer.bootstrapOwners, set store.substrateWrites to false and run that command.",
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
