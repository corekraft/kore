import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { loadRepository, type Repository } from "../config/index.js";
import {
  liveEnvironment,
  ProcessRunner,
  type Runner,
} from "../runtime/index.js";
import { assertLocalProfile } from "./local-profile.js";
import { KeycloakTestUsers } from "./keycloak-test-user.js";
import {
  approveSignIn,
  proofPersonMakeCommand,
  userCodesFrom,
} from "./proof-person-sign-in.js";
import {
  forgetState,
  loadState,
  refuseOtherContext,
  removeEarlierPerson,
  saveState,
} from "./proof-person-state.js";

const serviceName = "kore-agent-runtime";
const login = "proof-person";

type Users = Pick<KeycloakTestUsers, "create" | "remove" | "findIdByUsername">;

interface MadePerson {
  username: string;
  password: string;
  subject: string;
}

const configMapName = "agent-runtime-person";

function serviceNamespaceOf(repository: Repository): string {
  const component = repository.catalog.components.find(
    ({ name }) => name === serviceName,
  );
  if (component === undefined) {
    throw new Error(
      `No component named ${serviceName}. Add it to infra/catalog/components.yaml. Then run ${proofPersonMakeCommand}`,
    );
  }
  return component.namespace;
}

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
      serviceNamespaceOf(repository),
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
      `The ConfigMap ${configMapName} in ${serviceNamespaceOf(repository)} is owned by "${owner}", not by ${login}. Nothing was changed. Leave that ConfigMap unchanged, and run \`${proofPersonMakeCommand}\` on a cluster where no other owner has set it.`,
    );
  }
  return existing.metadata?.resourceVersion ?? "";
}

async function makeProofPerson(
  repository: Repository,
  runner: Runner,
  users: Users,
  state: string,
  version: string | undefined,
): Promise<MadePerson> {
  const username = `${login}-${randomBytes(4).toString("hex")}`;
  const password = randomBytes(24).toString("base64url");
  const kubeContext = repository.environment.kubeContext;
  await saveState(state, { kubeContext, username });
  const subject = await users.create(username, password);
  try {
    await saveState(state, { kubeContext, username, subject });
    const kubectl = (args: string[], input?: string) =>
      runKubectl(repository, runner, args, input);
    await kubectl(
      [version === undefined ? "create" : "replace", "--filename=-"],
      JSON.stringify({
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: {
          name: configMapName,
          namespace: serviceNamespaceOf(repository),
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
  } catch (error) {
    try {
      await users.remove(subject);
    } catch (removeError) {
      throw new Error(
        `${messageOf(error)}. Removing the person ${username} also failed: ${messageOf(removeError)}. The saved state keeps ${username}, so the next run removes it.`,
        { cause: error },
      );
    }
    await forgetPersonState(state, subject);
    throw error;
  }
  return { username, password, subject };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function forgetPersonState(state: string, subject: string) {
  if ((await loadState(state))?.subject === subject) {
    await forgetState(state);
  }
}

export async function runProofPerson(
  repository: Repository,
  runner: Runner,
  users: Users,
  state: string,
  codes: AsyncIterable<string> | Iterable<string> = [],
): Promise<void> {
  const earlier = await loadState(state);
  refuseOtherContext(repository.environment.kubeContext, state, earlier);
  const version = await refuseForeignConfigMap(repository, runner);
  await removeEarlierPerson(users, earlier);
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
    await forgetPersonState(state, person.subject);
  }
}

export async function runMakeStep(
  repository: Repository,
  runner: Runner,
  state: string,
  codes: AsyncIterable<string> | Iterable<string>,
): Promise<void> {
  await assertLocalProfile(repository, runner);
  const users = await KeycloakTestUsers.connect(repository, runner);
  await runProofPerson(repository, runner, users, state, codes);
}

export function stateDirectoryOf([step, state]: string[]): string {
  if (step === "make" && state !== undefined) {
    return state;
  }
  throw new Error(
    `Give a step and a state directory. Run \`${proofPersonMakeCommand}\`.`,
  );
}

async function main(args: string[]): Promise<void> {
  const state = stateDirectoryOf(args);
  const repository = await loadRepository(liveEnvironment());
  const runner = new ProcessRunner();
  await runMakeStep(repository, runner, state, userCodesFrom(process.stdin));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main(process.argv.slice(2));
}
