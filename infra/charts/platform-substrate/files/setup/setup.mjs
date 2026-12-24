const tool = async (ate, args) => {
  const reply = await ate(args);
  if (reply.code === 0) return reply;
  const failure = new Error(
    `kubectl-ate ${args.join(" ")} failed: ${reply.stderr.trim()}\nCheck that the pods of ate-api-server are ready and that apiServer.bootstrapOwners names the setup Job. Then run \`kore platform up --environment <environment>\` again, with agent-runtime.sandbox-api off. To stop instead, take the setup account out of apiServer.bootstrapOwners, set store.substrateWrites to false and run that command.`,
  );
  failure.missing = reply.stderr.includes("code = NotFound");
  throw failure;
};

async function read(ate, args) {
  try {
    const { stdout } = await tool(ate, args);
    return stdout.trim() ? JSON.parse(stdout) : undefined;
  } catch (error) {
    if (error.missing) return undefined;
    throw error;
  }
}

const members = (policy) =>
  (policy?.bindings ?? []).flatMap((binding) => binding.members ?? []);

const comparable = (bindings = []) =>
  JSON.stringify(
    bindings
      .map(({ role, members = [] }) => [role, [...members].sort()])
      .sort(([a], [b]) => a.localeCompare(b)),
  );

async function gitFile(read, name) {
  try {
    return JSON.parse(await read(name));
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

export async function gitFiles(read) {
  const policy = await gitFile(read, "access-policy.json");
  if (!policy) {
    throw new Error(
      "The file /setup/access-policy.json is not there, so the setup has no access policy of git. Git renders it in the ConfigMap substrate-setup of infra/charts/platform-substrate. Run `kore platform up --environment <environment>` again, with agent-runtime.sandbox-api off.",
    );
  }
  return { policy, template: await gitFile(read, "actor-template.json") };
}

async function refuseGlobalMembers(ate) {
  const named = members(await read(ate, ["get", "access-policy", "--global"]));
  if (named.length === 0) return;
  throw new Error(
    `The global access policy names ${named.join(", ")}. Git gives the global policy no member. Stop and ask agent-runtime for the command that removes it, which the issue "A person reads every agent sandbox of an environment, read only" tracks (https://github.com/corekraft/kore/issues/8952). Then run \`kore platform up --environment <environment>\` again, with agent-runtime.sandbox-api off.`,
  );
}

async function keepAtespace({ ate, atespace }) {
  if (await read(ate, ["get", "atespace", atespace])) return [];
  await tool(ate, ["create", "atespace", atespace]);
  return [`made atespace ${atespace}`];
}

async function keepPolicy({ ate, write, atespace, policy }) {
  const scope = ["access-policy", "-a", atespace];
  const stored = await read(ate, ["get", ...scope]);
  if (comparable(stored?.bindings) === comparable(policy.bindings)) return [];
  const sent = stored
    ? {
        metadata: {
          uid: stored.metadata.uid,
          version: stored.metadata.version,
        },
        bindings: policy.bindings,
      }
    : policy;
  const file = await write("access-policy.json", JSON.stringify(sent));
  await tool(ate, [stored ? "update" : "create", ...scope, "-f", file]);
  return [
    stored
      ? `set the access policy of atespace ${atespace} back to git`
      : `made the access policy of atespace ${atespace}`,
  ];
}

async function refuseBesideSandbox({ ate, atespace }) {
  const actors =
    (await read(ate, ["get", "actors", "-a", atespace]))?.actors ?? [];
  if (actors.length === 0) return;
  const names = actors.map((actor) => actor.metadata.name).join(", ");
  throw new Error(
    `Atespace ${atespace} holds the sandbox ${names}, and a golden build must not run beside a sandbox. A stop does not remove a sandbox from this list. Delete each one only as the step of the image change that lists and deletes each agent sandbox says, after its recorded decision. That step is in the record "Kore installs Agent Substrate from unchanged copies of its upstream files" (docs/domains/agent-runtime/decisions/0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md). Then run \`kore platform up --environment <environment>\` again.`,
  );
}

async function keepTemplate({ ate, write, atespace, template }) {
  if (!template) {
    return ["made no actor template: no sandbox image is named"];
  }
  const { name } = template.metadata;
  if (await read(ate, ["get", "actor-template", name, "-a", atespace])) {
    return [];
  }
  await refuseBesideSandbox({ ate, atespace });
  const file = await write("actor-template.json", JSON.stringify(template));
  await tool(ate, ["create", "actor-template", "-f", file]);
  return [`made actor template ${name}`];
}

export async function setUp(wanted) {
  await refuseGlobalMembers(wanted.ate);
  let changes = 0;
  for (const keep of [keepAtespace, keepPolicy, keepTemplate]) {
    for (const line of await keep(wanted)) {
      wanted.log(line);
      changes += 1;
    }
  }
  if (changes === 0) wanted.log("changed nothing");
}
