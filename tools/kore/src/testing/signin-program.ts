import { chromiumProgram } from "./chromium-program.js";

export interface SignInPaths {
  startPath: string;
  signedInCallPath: string;
  anonymousPath: string;
}

export const backstageSignInPaths: SignInPaths = {
  startPath: "/oauth2/start?rd=/",
  signedInCallPath: "/.backstage/health/v1/readiness",
  anonymousPath: "/",
};

export interface SignInProgramOptions {
  host: string;
  keycloakHost: string;
  port: number;
  username: string;
  password: string;
  paths?: SignInPaths | undefined;
  pageVisit?: { path: string; expectedText: string } | undefined;
}

const line = (...rows: string[]): string => rows.join(String.fromCharCode(10));

function origin(host: string, port: number): string {
  return port === 443 ? `https://${host}` : `https://${host}:${port}`;
}

const refusedPageFacts =
  "({ title: document.title, signInPage: !!document.body && /Sign in with Keycloak OIDC/.test(document.body.innerText), appRoot: document.querySelector('#root') !== null, appBundle: document.querySelector('script[src*=\"/static/\"]') !== null })";

function pageVisitLines(
  visit: { path: string; expectedText: string } | undefined,
  hostOrigin: string,
): string[] {
  if (visit === undefined) {
    return [];
  }
  return [
    `const pageUrl = ${JSON.stringify(hostOrigin + visit.path)};`,
    `const pageExpectedText = ${JSON.stringify(visit.expectedText)};`,
    "await chromium.go(signedIn, pageUrl);",
    "const pageShows = () => chromium.evaluate(signedIn, hostIs(backstageHost) + ' && !!document.body && document.body.innerText.indexOf(' + JSON.stringify(pageExpectedText) + ') !== -1').then((shows) => shows === true, () => false);",
    "const pageDeadline = Date.now() + 20000;",
    "while (Date.now() < pageDeadline && !(await pageShows())) { await new Promise((done) => setTimeout(done, 250)); }",
    "const pageText = await chromium.evaluate(signedIn, 'document.body ? document.body.innerText : \"\"');",
    "const pageScreenshot = await chromium.screenshot(signedIn);",
  ];
}

function pageReturnText(visit: { path: string } | undefined): string {
  return visit === undefined
    ? ""
    : ", page: { text: pageText, screenshot: pageScreenshot }";
}

export function signInProgram(options: SignInProgramOptions): string {
  const { host, keycloakHost } = options;
  const paths = options.paths;
  const hostOrigin = origin(host, options.port);
  const targetPaths = paths ?? backstageSignInPaths;
  const visit = options.pageVisit;
  const backstageUrl = `${hostOrigin}${targetPaths.anonymousPath}`;
  const signInStartUrl = `${hostOrigin}${targetPaths.startPath}`;
  const signedInCallUrl = `${hostOrigin}${targetPaths.signedInCallPath}`;
  const keycloakOrigin = origin(keycloakHost, options.port);
  const ownOauthRedirect =
    paths === undefined
      ? ""
      : " || location.indexOf(hostOrigin + '/oauth2/') === 0";
  const afterSignIn =
    paths === undefined
      ? "Backstage after sign-in"
      : "the target after sign-in";
  const flow = line(
    `const credentials = ${JSON.stringify({ username: options.username, password: options.password })};`,
    `const backstageUrl = ${JSON.stringify(backstageUrl)};`,
    `const signInStartUrl = ${JSON.stringify(signInStartUrl)};`,
    `const signedInCallUrl = ${JSON.stringify(signedInCallUrl)};`,
    `const backstageHost = ${JSON.stringify(host)};`,
    `const keycloakHost = ${JSON.stringify(keycloakHost)};`,
    `const keycloakOrigin = ${JSON.stringify(keycloakOrigin)};`,
    ...(paths === undefined
      ? []
      : [`const hostOrigin = ${JSON.stringify(hostOrigin)};`]),
    `const refusedPageFacts = ${JSON.stringify(refusedPageFacts)};`,
    "const hostIs = (host) => 'location.hostname === ' + JSON.stringify(host);",
    "const signedIn = await chromium.newPage();",
    "await chromium.go(signedIn, signInStartUrl);",
    "await chromium.waitFor(signedIn, hostIs(keycloakHost) + ' && !!document.querySelector(\"#kc-login\")', 'the Keycloak sign-in form');",
    "await chromium.type(signedIn, '#username', credentials.username);",
    "await chromium.type(signedIn, '#password', credentials.password);",
    "await chromium.evaluate(signedIn, 'document.querySelector(\"#kc-login\").click(), true');",
    "await chromium.waitFor(signedIn, hostIs(backstageHost) + ' && document.readyState === \"complete\"', '" +
      afterSignIn +
      "');",
    "const call = await chromium.evaluate(signedIn, 'fetch(' + JSON.stringify(signedInCallUrl) + ').then((reply) => ({ status: reply.status, host: new URL(reply.url).hostname }))');",
    ...pageVisitLines(visit, hostOrigin),
    "const anonymous = await chromium.newPage();",
    "await chromium.go(anonymous, backstageUrl);",
    "const answered = () => anonymous.documents.some((response) => response.url.indexOf(backstageUrl) === 0);",
    "for (let waited = 0; !answered() && waited < 120; waited++) { await new Promise((done) => setTimeout(done, 500)); }",
    "const first = anonymous.documents.find((response) => response.url.indexOf(backstageUrl) === 0);",
    "const headers = Object.fromEntries(Object.entries(first ? first.headers || {} : {}).map(([name, value]) => [name.toLowerCase(), value]));",
    "const location = String(headers.location || '');",
    `const redirected = first !== undefined && [301, 302, 303, 307, 308].includes(first.status) && (location.indexOf('/oauth2/') === 0 || location.indexOf(keycloakOrigin) === 0${ownOauthRedirect});`,
    "let page = null;",
    "if (first !== undefined && first.status === 403) {",
    "  await chromium.waitFor(anonymous, 'document.readyState === \"complete\"', 'the refused page to finish loading');",
    "  page = await chromium.evaluate(anonymous, refusedPageFacts);",
    "}",
    "const signInPage = page !== null && page.title === 'Sign In' && page.signInPage === true && page.appRoot === false && page.appBundle === false;",
    "const refused = first !== undefined && (first.status === 401 || redirected || (first.status === 403 && signInPage));",
    "return { assertions: [",
    "  { name: 'signed-in call succeeds', ok: call.status === 200 && call.host === backstageHost, status: call.status, host: call.host },",
    "  { name: 'request with no sign-in is refused', ok: refused, status: first ? first.status : null, location: location || null, title: page ? page.title : null },",
    `]${pageReturnText(visit)} };`,
  );
  return chromiumProgram([host, keycloakHost], flow, {
    screenshot: visit !== undefined,
  });
}
