import { createInterface } from "node:readline";
import {
  gatewayEntryPort,
  keycloakHostname,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { defaultRealm } from "./keycloak-test-user.js";

export interface SignInPerson {
  username: string;
  password: string;
}

export async function* userCodesFrom(
  input: NodeJS.ReadableStream,
): AsyncGenerator<string> {
  yield* createInterface({ input });
}

interface Page {
  body: string;
  address: string;
  status: number;
  redirect: string | undefined;
}

const deviceLoginSuccess = "Device Login Successful";

export const proofPersonMakeCommand =
  "npm --prefix tools/kore run build && node tools/kore/dist/src/testing/proof-person.js make <state-directory>";

const line = (key: string, value: string): string =>
  `${key} = ${JSON.stringify(value)}`;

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
  cookies: Map<string, string>,
  url: string,
  fields: [string, string][] = [],
): Promise<Page> {
  const cookieLine =
    cookies.size === 0
      ? []
      : [
          line(
            "cookie",
            [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
          ),
        ];
  const { stdout } = await runner.run(
    "curl",
    [
      "--silent",
      "--show-error",
      "--insecure",
      "--resolve",
      `${host}:${gatewayEntryPort}:127.0.0.1`,
      "--dump-header",
      "-",
      "--config",
      "-",
    ],
    {
      capture: true,
      input: [
        line("url", url),
        ...cookieLine,
        ...fields.map(([name, value]) =>
          line("data-urlencode", `${name}=${value}`),
        ),
      ].join("\n"),
    },
  );
  const split = /\r?\n\r?\n/.exec(stdout);
  const head = split === null ? stdout : stdout.slice(0, split.index);
  const body =
    split === null ? "" : stdout.slice(split.index + split[0].length);
  for (const match of head.matchAll(
    /^set-cookie:\s*([^=;\s]+)=([^;\r\n]*)/gim,
  )) {
    cookies.set(match[1]!, match[2]!);
  }
  const status = Number(/^HTTP\/\S+ (\d+)/m.exec(head)?.[1] ?? 0);
  const redirect = /^location:\s*(\S+)/im.exec(head)?.[1];
  return { body, address: url, status, redirect };
}

export async function approveSignIn(
  repository: Repository,
  runner: Runner,
  person: SignInPerson,
  userCode: string,
  verificationAddress?: string,
): Promise<void> {
  const host = keycloakHostname(repository.environment);
  const cookies = new Map<string, string>();
  const fetchOnce = (url: string, fields: [string, string][] = []) =>
    fetchPage(runner, host, cookies, url, fields);
  const open = async (url: string, fields: [string, string][] = []) => {
    const page = await fetchOnce(url, fields);
    if (page.redirect === undefined) {
      return page;
    }
    const target = atIssuer(new URL(page.redirect, url).href, host, "redirect");
    const keepsBody = page.status === 307 || page.status === 308;
    return fetchOnce(target, keepsBody ? fields : []);
  };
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
      `Keycloak showed no sign-in form for that code. Run \`${proofPersonMakeCommand}\`, then start the sign-in again and pass the new code.`,
    );
  }
  let page = await open(formTarget(signIn, signInPage, host), [
    ["username", person.username],
    ["password", person.password],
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
      `Keycloak refused the made-up person or asks for more than a password. Run \`${proofPersonMakeCommand}\` on this cluster.`,
    );
  }
  if (!page.body.includes(deviceLoginSuccess)) {
    throw new Error(
      `Keycloak answered HTTP ${page.status} without the device login success page, so the code was not granted. Run \`${proofPersonMakeCommand}\`, then start the sign-in again and pass the new code.`,
    );
  }
}
