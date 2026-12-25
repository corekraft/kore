import { randomBytes } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadRepository, type Repository } from "../config/index.js";
import {
  liveEnvironment,
  ProcessRunner,
  type Runner,
} from "../runtime/index.js";
import { KeycloakTestUsers } from "./keycloak-test-user.js";
import { approveSignIn, userCodesFrom } from "./proof-person-sign-in.js";

const serviceNamespace = "agent-runtime";
const login = "proof-person";

type Users = Pick<KeycloakTestUsers, "create" | "remove" | "findIdByUsername">;

interface SavedPerson {
  username?: string;
  subject?: string;
}

interface MadePerson {
  username: string;
  password: string;
  subject: string;
}

const stateFile = (state: string): string => join(state, "proof-person.json");

async function saveState(state: string, saved: SavedPerson): Promise<void> {
  const temporary = join(
    state,
    `proof-person.${randomBytes(4).toString("hex")}.tmp`,
  );
  await writeFile(temporary, JSON.stringify(saved));
  await rename(temporary, stateFile(state));
}

const configMapName = "agent-runtime-person";

function runKubectl(
  repository: Repository,
  runner: Runner,
  args: string[],
  input?: string,
) {
  return runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "--namespace",
      serviceNamespace,
      ...args,
    ],
    { capture: true, ...(input === undefined ? {} : { input }) },
  );
}

async function refuseForeignConfigMap(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  const { stdout } = await runKubectl(repository, runner, [
    "get",
    "configmap",
    configMapName,
    "--ignore-not-found",
    "--output=json",
  ]);
  if (stdout.trim() === "") {
    return undefined;
  }
  const existing = JSON.parse(stdout) as {
    metadata?: { resourceVersion?: string };
    data?: Record<string, string>;
  };
  const owner = existing.data?.["owner-login"] ?? "nobody";
  if (owner !== login) {
    throw new Error(
      `The ConfigMap ${configMapName} in ${serviceNamespace} is owned by "${owner}", not by ${login}. Nothing was changed. Leave that ConfigMap unchanged, and run the make step again on a cluster where no other owner has set it.`,
    );
  }
  return existing.metadata?.resourceVersion ?? "";
}

async function earlierPerson(state: string): Promise<SavedPerson | undefined> {
  try {
    return JSON.parse(await readFile(stateFile(state), "utf8")) as SavedPerson;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function removeEarlierPerson(users: Users, state: string): Promise<void> {
  const earlier = await earlierPerson(state);
  if (earlier === undefined) {
    return;
  }
  const subject =
    earlier.subject ??
    (earlier.username === undefined
      ? undefined
      : await users.findIdByUsername(earlier.username));
  if (subject !== undefined) {
    await users.remove(subject);
  }
}

async function makeProofPerson(
  repository: Repository,
  runner: Runner,
  users: Pick<KeycloakTestUsers, "create">,
  state: string,
  version: string | undefined,
): Promise<MadePerson> {
  const username = `${login}-${randomBytes(4).toString("hex")}`;
  const password = randomBytes(24).toString("base64url");
  await saveState(state, { username });
  const subject = await users.create(username, password);
  await saveState(state, { username, subject });
  const kubectl = (args: string[], input?: string) =>
    runKubectl(repository, runner, args, input);
  await kubectl(
    [version === undefined ? "create" : "replace", "--filename=-"],
    JSON.stringify({
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: {
        name: "agent-runtime-person",
        namespace: serviceNamespace,
        ...(version === undefined ? {} : { resourceVersion: version }),
      },
      data: { "person-subject": subject, "owner-login": login },
    }),
  );
  await kubectl(["rollout", "restart", "deployment/agent-runtime"]);
  await kubectl([
    "rollout",
    "status",
    "deployment/agent-runtime",
    "--timeout=300s",
  ]);
  return { username, password, subject };
}

export async function runProofPerson(
  repository: Repository,
  runner: Runner,
  users: Users,
  state: string,
  codes: AsyncIterable<string> | Iterable<string> = [],
): Promise<void> {
  const version = await refuseForeignConfigMap(repository, runner);
  await removeEarlierPerson(users, state);
  const person = await makeProofPerson(
    repository,
    runner,
    users,
    state,
    version,
  );
  try {
    for await (const code of codes) {
      await approveSignIn(repository, runner, person, code);
    }
  } finally {
    await users.remove(person.subject);
    await rm(stateFile(state), { force: true });
  }
}

async function main([step, state]: string[]): Promise<void> {
  const repository = await loadRepository(liveEnvironment());
  const runner = new ProcessRunner();
  if (step === "make" && state !== undefined) {
    const users = await KeycloakTestUsers.connect(repository, runner);
    await runProofPerson(
      repository,
      runner,
      users,
      state,
      userCodesFrom(process.stdin),
    );
  } else {
    throw new Error("Give a step: 'make <state-directory>'.");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main(process.argv.slice(2));
}
