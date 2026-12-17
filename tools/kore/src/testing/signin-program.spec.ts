import { Script } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chromiumProgram } from "./chromium-program.js";
import { signInProgram } from "./signin-program.js";

vi.mock("./chromium-program.js", () => ({
  chromiumProgram: vi.fn((_hosts: readonly string[], flow: string) => flow),
}));

const password = "Qx3-operator_pw-Rt8";
const options = {
  host: "backstage.kore.internal",
  keycloakHost: "keycloak.platform.kore.internal",
  port: 443,
  username: "kore-signin-check-a1",
  password,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("signInProgram", () => {
  it("hands exactly the Backstage and Keycloak hosts to the browser program", () => {
    signInProgram(options);
    expect(chromiumProgram).toHaveBeenCalledWith(
      ["backstage.kore.internal", "keycloak.platform.kore.internal"],
      expect.any(String),
      { screenshot: false },
    );
  });

  it("names both assertions the check reports, in the flow it hands the browser", () => {
    const flow = signInProgram(options);
    expect(flow).toContain("name: 'signed-in call succeeds'");
    expect(flow).toContain("name: 'request with no sign-in is refused'");
  });

  it("carries the password once, as a literal in the flow, so it is streamed and never repeated", () => {
    const flow = signInProgram(options);
    expect(flow.split(password).length - 1).toBe(1);
  });

  it("gives the browser a flow that parses inside its async session callback", () => {
    const flow = signInProgram(options);
    expect(
      () => new Script("(async (chromium) => {" + flow + "})"),
    ).not.toThrow();
  });

  it("compares hostnames rather than host and port, so a non-default port still matches the expected page", () => {
    const flow = signInProgram({ ...options, port: 8443 });
    expect(flow).toContain("location.hostname === ");
    expect(flow).toContain("reply.url).hostname");
    expect(flow).not.toContain("location.host ===");
  });

  it("judges the first document answer to a request with no sign-in, not the page it finally lands on", () => {
    const flow = signInProgram(options);
    expect(flow).toContain("anonymous.documents.some(");
    expect(flow).not.toContain(
      "hostIs(keycloakHost) + ' && document.readyState",
    );
  });

  it("names the Keycloak host it is given in the sign-in form and the refused-request redirect, so both name the same host", () => {
    const flow = signInProgram(options);
    expect(flow).toContain(
      'const keycloakHost = "keycloak.platform.kore.internal";',
    );
    expect(flow).toContain(
      'const keycloakOrigin = "https://keycloak.platform.kore.internal";',
    );
  });

  it("leaves 443 out of the URLs and names a non-default port in them", () => {
    expect(signInProgram(options)).toContain(
      'const backstageUrl = "https://backstage.kore.internal/";',
    );
    expect(signInProgram({ ...options, port: 8443 })).toContain(
      'const backstageUrl = "https://backstage.kore.internal:8443/";',
    );
  });
});

const serviceHost = "golden-path-example.platform.kore.internal";
const goldenPaths = {
  startPath: "/oauth2/authorization/golden-path",
  signedInCallPath: "/api/whoami",
  anonymousPath: "/api/whoami",
};

describe("signInProgram on a golden-path Service", () => {
  const serviceOptions = { ...options, host: serviceHost, paths: goldenPaths };

  it("starts at the Service's Spring sign-in, calls /api/whoami signed in, and makes its anonymous request there", () => {
    const flow = signInProgram(serviceOptions);
    expect(flow).toContain(
      'const signInStartUrl = "https://golden-path-example.platform.kore.internal/oauth2/authorization/golden-path";',
    );
    expect(flow).toContain(
      'const signedInCallUrl = "https://golden-path-example.platform.kore.internal/api/whoami";',
    );
    expect(flow).toContain(
      'const backstageUrl = "https://golden-path-example.platform.kore.internal/api/whoami";',
    );
  });

  it("hands the browser the Service's host and Keycloak's, and no Backstage host", () => {
    signInProgram(serviceOptions);
    expect(chromiumProgram).toHaveBeenCalledWith(
      [
        "golden-path-example.platform.kore.internal",
        "keycloak.platform.kore.internal",
      ],
      expect.any(String),
      { screenshot: false },
    );
  });

  it("keeps Backstage's own start, readiness and root paths when no paths are given", () => {
    const flow = signInProgram(options);
    expect(flow).toContain(
      'const signInStartUrl = "https://backstage.kore.internal/oauth2/start?rd=/";',
    );
    expect(flow).toContain(
      'const signedInCallUrl = "https://backstage.kore.internal/.backstage/health/v1/readiness";',
    );
    expect(flow).toContain(
      'const backstageUrl = "https://backstage.kore.internal/";',
    );
  });
});

const backstageProgramLines = [
  'const credentials = {"username":"kore-signin-check-a1","password":"Qx3-operator_pw-Rt8"};',
  'const backstageUrl = "https://backstage.kore.internal/";',
  'const signInStartUrl = "https://backstage.kore.internal/oauth2/start?rd=/";',
  'const signedInCallUrl = "https://backstage.kore.internal/.backstage/health/v1/readiness";',
  'const backstageHost = "backstage.kore.internal";',
  'const keycloakHost = "keycloak.platform.kore.internal";',
  'const keycloakOrigin = "https://keycloak.platform.kore.internal";',
  "const refusedPageFacts = \"({ title: document.title, signInPage: !!document.body && /Sign in with Keycloak OIDC/.test(document.body.innerText), appRoot: document.querySelector('#root') !== null, appBundle: document.querySelector('script[src*=\\\"/static/\\\"]') !== null })\";",
  "const hostIs = (host) => 'location.hostname === ' + JSON.stringify(host);",
  "const signedIn = await chromium.newPage();",
  "await chromium.go(signedIn, signInStartUrl);",
  "await chromium.waitFor(signedIn, hostIs(keycloakHost) + ' && !!document.querySelector(\"#kc-login\")', 'the Keycloak sign-in form');",
  "await chromium.type(signedIn, '#username', credentials.username);",
  "await chromium.type(signedIn, '#password', credentials.password);",
  "await chromium.evaluate(signedIn, 'document.querySelector(\"#kc-login\").click(), true');",
  "await chromium.waitFor(signedIn, hostIs(backstageHost) + ' && document.readyState === \"complete\"', 'Backstage after sign-in');",
  "const call = await chromium.evaluate(signedIn, 'fetch(' + JSON.stringify(signedInCallUrl) + ').then((reply) => ({ status: reply.status, host: new URL(reply.url).hostname }))');",
  "const anonymous = await chromium.newPage();",
  "await chromium.go(anonymous, backstageUrl);",
  "const answered = () => anonymous.documents.some((response) => response.url.indexOf(backstageUrl) === 0);",
  "for (let waited = 0; !answered() && waited < 120; waited++) { await new Promise((done) => setTimeout(done, 500)); }",
  "const first = anonymous.documents.find((response) => response.url.indexOf(backstageUrl) === 0);",
  "const headers = Object.fromEntries(Object.entries(first ? first.headers || {} : {}).map(([name, value]) => [name.toLowerCase(), value]));",
  "const location = String(headers.location || '');",
  "const redirected = first !== undefined && [301, 302, 303, 307, 308].includes(first.status) && (location.indexOf('/oauth2/') === 0 || location.indexOf(keycloakOrigin) === 0);",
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
  "] };",
];

describe("signInProgram for Backstage keeps its program text", () => {
  it("emits the Backstage program byte for byte, with none of the golden-path lines", () => {
    expect(signInProgram(options)).toBe(backstageProgramLines.join("\n"));
  });

  it("adds its own origin and the absolute /oauth2/ redirect only for a target given its own paths", () => {
    const flow = signInProgram({
      ...options,
      host: "golden-path-example.platform.kore.internal",
      paths: {
        startPath: "/oauth2/authorization/golden-path",
        signedInCallPath: "/api/whoami",
        anonymousPath: "/api/whoami",
      },
    });
    expect(flow).toContain(
      'const hostOrigin = "https://golden-path-example.platform.kore.internal";',
    );
    expect(flow).toContain("location.indexOf(hostOrigin + '/oauth2/') === 0");
    expect(signInProgram(options)).not.toContain("hostOrigin");
  });
});

describe("signInProgram for a page visit", () => {
  const visit = {
    ...options,
    pageVisit: { path: "/catalog", expectedText: "Now: Undercurrent cockpit." },
  };

  it("opens the given page path on the target host after sign-in, and reads its visible text and screenshot", () => {
    const flow = signInProgram(visit);
    expect(flow).toContain(
      'const pageUrl = "https://backstage.kore.internal/catalog";',
    );
    expect(flow).toContain("await chromium.go(signedIn, pageUrl);");
    expect(flow).toContain("innerText");
    expect(flow).toContain("await chromium.screenshot(signedIn);");
  });

  it("returns the visible text and screenshot of the page only when a page is asked for", () => {
    expect(signInProgram(options)).not.toContain("pageScreenshot");
    expect(signInProgram(visit)).toContain(
      "page: { text: pageText, screenshot: pageScreenshot }",
    );
  });

  it("asks the browser for screenshots only when a page is asked for", () => {
    signInProgram(visit);
    expect(chromiumProgram).toHaveBeenLastCalledWith(
      expect.any(Array),
      expect.any(String),
      { screenshot: true },
    );
  });

  it("reads no cookie when it checks a page, so no cookie value reaches the output", () => {
    expect(signInProgram(visit)).not.toContain("cookies(");
  });

  it("gives the browser a page-visit flow that parses inside its async session callback", () => {
    const flow = signInProgram(visit);
    expect(
      () => new Script("(async (chromium) => {" + flow + "})"),
    ).not.toThrow();
  });
});

describe("signInProgram waits for the expected text of a page", () => {
  const expectedText = "Now: Undercurrent cockpit.";
  const visit = { ...options, pageVisit: { path: "/catalog", expectedText } };

  it("polls the page for the expected text for at most 20 s", () => {
    const flow = signInProgram(visit);
    expect(flow).toContain("const pageDeadline = Date.now() + 20000;");
    expect(flow).toContain(
      "while (Date.now() < pageDeadline && !(await pageShows()))",
    );
  });

  it("matches the page text against the expected text the caller gives, as a literal", () => {
    expect(signInProgram(visit)).toContain(
      'const pageExpectedText = "Now: Undercurrent cockpit.";',
    );
  });

  it("reads the page text only after the poll, so a page that loads its data late is read whole", () => {
    const flow = signInProgram(visit);
    const polled = flow.indexOf("while (Date.now() < pageDeadline");
    const read = flow.indexOf("const pageText = ");
    expect(polled).toBeGreaterThan(-1);
    expect(read).toBeGreaterThan(polled);
  });

  it("reads and photographs the page once the poll ends, even when the text never shows", () => {
    const flow = signInProgram(visit);
    const polled = flow.indexOf("while (Date.now() < pageDeadline");
    const read = flow.indexOf("const pageText = ");
    const picture = flow.indexOf("const pageScreenshot = ");
    expect(picture).toBeGreaterThan(read);
    expect(flow).not.toContain("'the page to finish loading'");
    expect(polled).toBeLessThan(read);
  });

  it("polls for the expected text only when a page is asked for", () => {
    expect(signInProgram(options)).not.toContain("pageDeadline");
  });
});

describe("signInProgram takes the screenshot of the page only", () => {
  const visit = {
    ...options,
    pageVisit: { path: "/catalog", expectedText: "Now: Undercurrent cockpit." },
  };

  it("takes the screenshot after sign-in is submitted and the wait for the expected text has ended, so the form is never in it", () => {
    const flow = signInProgram(visit);
    const submitted = flow.indexOf(".click(), true");
    const loaded = flow.indexOf("while (Date.now() < pageDeadline");
    const screenshot = flow.indexOf("await chromium.screenshot(signedIn);");
    expect(submitted).toBeGreaterThan(-1);
    expect(loaded).toBeGreaterThan(submitted);
    expect(screenshot).toBeGreaterThan(loaded);
  });

  it("passes the browser no password to the screenshot step, only the page it reads", () => {
    const flow = signInProgram(visit);
    expect(flow).toContain("await chromium.screenshot(signedIn);");
    expect(
      flow.split("\n").find((text) => text.includes("chromium.screenshot(")),
    ).not.toContain(password);
  });
});
