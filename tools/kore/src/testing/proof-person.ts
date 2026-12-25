import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadRepository, type Repository } from "../config/index.js";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { KeycloakTestUsers } from "./keycloak-test-user.js";

const serviceNamespace = "agent-runtime";
const login = "proof-person";

const stateFile = (state: string): string => join(state, "proof-person.json");

export async function makeProofPerson(
  repository: Repository,
  runner: Runner,
  users: Pick<KeycloakTestUsers, "create">,
  state: string,
): Promise<void> {
  const username = `${login}-${randomBytes(4).toString("hex")}`;
  const password = randomBytes(24).toString("base64url");
  await writeFile(stateFile(state), JSON.stringify({ username, password }), {
    mode: 0o600,
  });
  const subject = await users.create(username, password);
  const kubectl = (args: string[], input?: string) =>
    runner.run(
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
  await kubectl(
    ["apply", "--filename=-"],
    JSON.stringify({
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: { name: "agent-runtime-person", namespace: serviceNamespace },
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
}

async function main([step, state]: string[]): Promise<void> {
  const repository = await loadRepository("local");
  const runner = new ProcessRunner();
  if (step === "make" && state !== undefined) {
    const users = await KeycloakTestUsers.connect(repository, runner);
    await makeProofPerson(repository, runner, users, state);
  } else {
    throw new Error("Give a step: 'make <state-directory>'.");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main(process.argv.slice(2));
}
