import { Script } from "node:vm";
import type { SignInAssertion } from "./signin-check.js";

export const sessionToken = [
  "eyJhbGciOiJSUzI1NiJ9",
  "eyJzdWIiOiJrb3JlLXRlc3QifQ",
  "c2lnbmF0dXJlLWJ5dGVz",
].join(".");

export interface FakeDocument {
  url: string;
  status: number;
  headers?: Record<string, string>;
}

export interface FakeCookie {
  name: string;
  domain: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string | null;
}

export interface TokenPageScenario {
  cookies?: FakeCookie[];
  documents?: FakeDocument[];
  localStorage?: Record<string, string>;
  sessionStorage?: Record<string, string>;
  cookie?: string;
  html?: string;
  href?: string;
  whoami?: { status: number; body: string };
}

export interface TokenFlowRun {
  assertions: SignInAssertion[];
  navigations: { url: string }[];
}

function store(entries: Record<string, string> = {}) {
  const keys = Object.keys(entries);
  return {
    length: keys.length,
    key: (index: number) => keys[index],
    getItem: (key: string) => entries[key] ?? null,
  };
}

function pageGlobals(scenario: TokenPageScenario) {
  const whoami = scenario.whoami ?? {
    status: 200,
    body: '{"user":"kore-signin-check"}',
  };
  return {
    localStorage: store(scenario.localStorage),
    sessionStorage: store(scenario.sessionStorage),
    document: {
      cookie: scenario.cookie ?? "",
      readyState: "complete",
      documentElement: {
        outerHTML:
          scenario.html ?? '<html><body><div id="root"></div></body></html>',
      },
      querySelector: () => ({ click: () => undefined }),
    },
    location: {
      href:
        scenario.href ?? "https://golden-path-example.platform.kore.internal/",
    },
    fetch: (url: string) =>
      Promise.resolve({
        status: whoami.status,
        url,
        text: () => Promise.resolve(whoami.body),
      }),
    URL,
  };
}

export async function runTokenFlow(
  flow: string,
  scenario: TokenPageScenario,
): Promise<TokenFlowRun> {
  const navigations: { url: string }[] = [];
  const signedIn = {
    documents: (scenario.documents ?? []).map((document) => ({
      ...document,
      headers: document.headers ?? {},
    })),
  };
  const globals = pageGlobals(scenario);
  const chromium = {
    newPage: () => Promise.resolve(signedIn),
    go: (_page: unknown, url: string) => {
      navigations.push({ url });
      return Promise.resolve();
    },
    cookies: () => Promise.resolve(scenario.cookies ?? []),
    waitFor: () => Promise.resolve(),
    type: () => Promise.resolve(),
    evaluate: (_page: unknown, expression: string) =>
      Promise.resolve(new Script(expression).runInNewContext(globals)),
  };
  const run = new Script(
    "(async (chromium) => {" + flow + "})",
  ).runInNewContext({ URL }) as (
    browser: typeof chromium,
  ) => Promise<{ assertions: SignInAssertion[] }>;
  const reply = await run(chromium);
  return { assertions: reply.assertions, navigations };
}
