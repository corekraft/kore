import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  gatewayEntryPort,
  keycloakHostname,
  loadRepository,
  type Repository,
} from "../config/index.js";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { defaultRealm, KeycloakTestUsers } from "./keycloak-test-user.js";

const serviceNamespace = "agent-runtime";
const login = "proof-person";

const stateFile = (state: string): string => join(state, "proof-person.json");

const line = (key: string, value: string): string =>
  `${key} = ${JSON.stringify(value)}`;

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

function actionOf(page: string): string | undefined {
  return /<form\b[^>]*\saction="([^"]+)"/
    .exec(page)?.[1]
    ?.replaceAll("&amp;", "&");
}

function hiddenFields(page: string): [string, string][] {
  return [...page.matchAll(/<input\b[^>]*type="hidden"[^>]*>/g)].flatMap(
    ([input]) => {
      const name = /\sname="([^"]*)"/.exec(input)?.[1];
      const value = /\svalue="([^"]*)"/.exec(input)?.[1];
      return name === undefined ? [] : [[name, value ?? ""]];
    },
  );
}

interface Page {
  body: string;
  address: string;
}

function atIssuer(address: string, host: string, what: string): string {
  const target = new URL(address);
  if (target.protocol !== "https:" || target.host !== host) {
    throw new Error(
      `Keycloak's ${what} points to ${target.protocol}//${target.host}, which is not https://${host}. Nothing was sent to it. Check the Keycloak hostname of the local environment, then start the sign-in again.`,
    );
  }
  return target.href;
}

function formTarget(action: string, page: Page, host: string): string {
  return atIssuer(new URL(action, page.address).href, host, "form");
}

async function fetchPage(
  runner: Runner,
  host: string,
  cookies: string,
  url: string,
  fields: [string, string][] = [],
): Promise<Page> {
  const { stdout } = await runner.run(
    "curl",
    [
      "--silent",
      "--show-error",
      "--insecure",
      "--location",
      "--resolve",
      `${host}:${gatewayEntryPort}:127.0.0.1`,
      "--cookie",
      cookies,
      "--cookie-jar",
      cookies,
      "--write-out",
      "\n%{url_effective}",
      "--config",
      "-",
    ],
    {
      capture: true,
      input: [
        line("url", url),
        ...fields.map(([name, value]) =>
          line("data-urlencode", `${name}=${value}`),
        ),
      ].join("\n"),
    },
  );
  const cut = stdout.lastIndexOf("\n");
  return { body: stdout.slice(0, cut), address: stdout.slice(cut + 1) };
}

export async function approveSignIn(
  repository: Repository,
  runner: Runner,
  state: string,
  userCode: string,
  verificationAddress?: string,
): Promise<void> {
  const host = keycloakHostname(repository.environment);
  const cookies = join(state, "proof-person.cookies");
  const open = (url: string, fields: [string, string][] = []) =>
    fetchPage(runner, host, cookies, url, fields);
  const { username, password } = JSON.parse(
    await readFile(stateFile(state), "utf8"),
  ) as { username: string; password: string };

  const device = new URL(
    atIssuer(
      verificationAddress ?? `https://${host}/realms/${defaultRealm}/device`,
      host,
      "verification address",
    ),
  );
  device.searchParams.set("user_code", userCode);
  const signInPage = await open(device.href);
  const signIn = actionOf(signInPage.body);
  if (signIn === undefined) {
    throw new Error(
      "Keycloak showed no sign-in form for that code. Start the sign-in again and pass the new code.",
    );
  }
  let page = await open(formTarget(signIn, signInPage, host), [
    ["username", username],
    ["password", password],
  ]);
  const consent = actionOf(page.body);
  if (consent !== undefined && page.body.includes('name="accept"')) {
    page = await open(formTarget(consent, page, host), [
      ...hiddenFields(page.body),
      ["accept", "Yes"],
    ]);
  }
  if (actionOf(page.body) !== undefined) {
    throw new Error(
      "Keycloak refused the made-up person or asks for more than a password. Run the make step again on this cluster.",
    );
  }
}

async function main([step, state, userCode]: string[]): Promise<void> {
  const repository = await loadRepository("local");
  const runner = new ProcessRunner();
  if (step === "make" && state !== undefined) {
    const users = await KeycloakTestUsers.connect(repository, runner);
    await makeProofPerson(repository, runner, users, state);
  } else if (step === "approve" && state && userCode) {
    await approveSignIn(repository, runner, state, userCode);
  } else {
    throw new Error(
      "Give a step: 'make <state-directory>' or 'approve <state-directory> <user-code>'.",
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main(process.argv.slice(2));
}
