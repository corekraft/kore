import { expect, test } from "vitest";
import { loadRepository } from "../config/index.js";
import { approveSignIn } from "./proof-person-sign-in.js";
import {
  consentButtonPage,
  consentPage,
  donePage,
  issuer,
  loginPage,
  recording,
  redirected,
  replied,
  signInFormAt,
} from "./proof-person.fixtures.js";

const person = { username: "proof-person-ab12", password: "secret-value" };

async function signInWith(replies: string[], userCode = "ABCD-EFGH") {
  const repository = await loadRepository("local");
  const { calls, runner } = recording({ replies });
  const failure = await approveSignIn(
    repository,
    runner,
    person,
    userCode,
  ).then(
    () => undefined,
    (error: unknown) => error as Error,
  );
  const curls = calls.filter(({ command }) => command === "curl");
  return { calls, curls, failure };
}

const refusedOutsideIssuer =
  /not https:\/\/keycloak\.platform\.kore\.internal\. Nothing was sent to it\./;

test("signs the person in and grants the code, with the password on no command line", async () => {
  const { curls, calls, failure } = await signInWith([
    replied({ body: loginPage }),
    replied({ body: consentPage }),
    replied({ body: donePage }),
  ]);

  expect(failure).toBeUndefined();
  expect(curls[0]!.input).toContain(
    `url = "${issuer}/realms/platform/device?user_code=ABCD-EFGH"`,
  );
  expect(curls[1]!.input).toContain(`url = "${issuer}/login?a=1&b=2"`);
  expect(curls[1]!.input).toContain("password=secret-value");
  expect(curls[2]!.input).toContain(`url = "${issuer}/consent"`);
  expect(curls[2]!.input).toContain('data-urlencode = "code=consent-code"');
  expect(curls[2]!.input).toContain('data-urlencode = "accept=Yes"');
  expect(JSON.stringify(calls.map(({ args }) => args))).not.toContain(
    "secret-value",
  );
});

test("keeps the session cookie in memory, sends it on the next request, and never names it on a command line", async () => {
  const { curls, calls } = await signInWith([
    replied({
      body: loginPage,
      setCookie: ["SESSION=abc123; Path=/; Secure"],
    }),
    replied({ body: consentPage }),
    replied({ body: donePage }),
  ]);

  expect(curls[1]!.input).toContain('cookie = "SESSION=abc123"');
  expect(JSON.stringify(calls.map(({ args }) => args))).not.toContain("abc123");
  expect(JSON.stringify(calls.map(({ args }) => args))).not.toContain(
    "cookie-jar",
  );
});

test("sends the password to the Keycloak host when the sign-in form names only a path", async () => {
  const { curls } = await signInWith([
    replied({
      body: signInFormAt(
        "/realms/platform/login-actions/authenticate?a=1&amp;b=2",
      ),
    }),
    replied({ body: donePage }),
  ]);

  expect(curls[1]!.input).toContain(
    `url = "${issuer}/realms/platform/login-actions/authenticate?a=1&b=2"`,
  );
  expect(curls[1]!.input).toContain("password=secret-value");
});

test("resolves a sign-in form that names a relative path on the address of the page that holds it", async () => {
  const { curls } = await signInWith([
    replied({ body: signInFormAt("login-actions/authenticate?a=1&amp;b=2") }),
    replied({ body: donePage }),
  ]);

  expect(curls[1]!.input).toContain(
    `url = "${issuer}/realms/platform/login-actions/authenticate?a=1&b=2"`,
  );
});

test("grants the code when the consent form names only a path", async () => {
  const { curls } = await signInWith([
    replied({ body: loginPage }),
    replied({
      body: consentPage.replace(
        /action="[^"]*"/,
        'action="/realms/platform/consent"',
      ),
    }),
    replied({ body: donePage }),
  ]);

  expect(curls[2]!.input).toContain(
    `url = "${issuer}/realms/platform/consent"`,
  );
  expect(curls[2]!.input).toContain('data-urlencode = "accept=Yes"');
});

test("grants the code when the consent is a button element and no submit input", async () => {
  const { curls } = await signInWith([
    replied({ body: loginPage }),
    replied({ body: consentButtonPage }),
    replied({ body: donePage }),
  ]);

  expect(curls[2]!.input).toContain(`url = "${issuer}/consent"`);
  expect(curls[2]!.input).toContain('data-urlencode = "code=consent-code"');
  expect(curls[2]!.input).toContain('data-urlencode = "accept=Yes"');
});

test.each([
  "https://other.example/login",
  "//other.example/login",
  "http://keycloak.platform.kore.internal/login",
  "https://keycloak.platform.kore.internal:8443/login",
  "https://keycloak.platform.kore.internal.other.example/login",
])("sends no password to a sign-in form at %s", async (action) => {
  const { curls, failure } = await signInWith([
    replied({ body: signInFormAt(action) }),
    replied({ body: donePage }),
  ]);

  expect(failure?.message).toMatch(refusedOutsideIssuer);
  expect(curls).toHaveLength(1);
});

test("sends no consent to a consent form on another origin", async () => {
  const { curls, failure } = await signInWith([
    replied({ body: loginPage }),
    replied({ body: consentPage.replace(issuer, "https://other.example") }),
  ]);

  expect(failure?.message).toMatch(refusedOutsideIssuer);
  expect(curls).toHaveLength(2);
});

test.each([
  [
    [replied({ body: "<p>Invalid code</p>" })],
    /no sign-in form .* Start the sign-in again/,
  ],
  [
    [replied({ body: loginPage }), replied({ body: loginPage })],
    /refused the made-up person.*make/,
  ],
])("says what to do when the pages are %j", async (replies, message) => {
  const { failure } = await signInWith(replies);

  expect(failure?.message).toMatch(message);
});

test.each([
  [[replied({ body: "<p>Invalid code</p>" })]],
  [[replied({ body: loginPage }), replied({ body: loginPage })]],
  [[replied({ body: signInFormAt("https://other.example/login") })]],
])(
  "keeps the password and the user code out of every error message, scenario %#",
  async (replies) => {
    const { failure } = await signInWith(replies);

    expect(failure).toBeInstanceOf(Error);
    expect(failure!.message).not.toContain("secret-value");
    expect(failure!.message).not.toContain("ABCD-EFGH");
  },
);

test("opens the verification address when it is on the origin of the issuer", async () => {
  const repository = await loadRepository("local");
  const { calls, runner } = recording({
    replies: [
      replied({ body: signInFormAt("/login") }),
      replied({ body: donePage }),
    ],
  });

  await approveSignIn(
    repository,
    runner,
    person,
    "ABCD-EFGH",
    `${issuer}/realms/other/device`,
  );

  expect(calls[0]!.input).toContain(
    `url = "${issuer}/realms/other/device?user_code=ABCD-EFGH"`,
  );
});

test("sends no request to a verification address on another origin", async () => {
  const repository = await loadRepository("local");
  const { calls, runner } = recording();

  await expect(
    approveSignIn(
      repository,
      runner,
      person,
      "ABCD-EFGH",
      "https://other.example/realms/platform/device",
    ),
  ).rejects.toThrow(refusedOutsideIssuer);
  expect(calls).toHaveLength(0);
});

test("follows a redirect that stays on the origin of the issuer", async () => {
  const { curls, failure } = await signInWith([
    redirected({ status: 302, location: "/realms/platform/login-actions/" }),
    replied({ body: signInFormAt("authenticate") }),
    replied({ body: donePage }),
  ]);

  expect(failure).toBeUndefined();
  expect(curls[2]!.input).toContain(
    `url = "${issuer}/realms/platform/login-actions/authenticate"`,
  );
});

test("sends no request to a redirect to another origin", async () => {
  const { curls, failure } = await signInWith([
    redirected({ status: 302, location: "https://other.example/login" }),
  ]);

  expect(failure?.message).toMatch(refusedOutsideIssuer);
  expect(curls).toHaveLength(1);
});

test("sends the password to no other origin when a 307 redirects the sign-in", async () => {
  const { curls, failure } = await signInWith([
    replied({ body: signInFormAt("/login") }),
    redirected({ status: 307, location: "https://other.example/login" }),
  ]);

  expect(failure?.message).toMatch(refusedOutsideIssuer);
  expect(curls).toHaveLength(2);
  expect(curls.some(({ input }) => input.includes("other.example"))).toBe(
    false,
  );
});

test("repeats the password on a 307 that stays on the origin of the issuer", async () => {
  const { curls } = await signInWith([
    replied({ body: signInFormAt("/login") }),
    redirected({ status: 307, location: "/realms/platform/login-2" }),
    replied({ body: donePage }),
  ]);

  expect(curls[2]!.input).toContain(
    `url = "${issuer}/realms/platform/login-2"`,
  );
  expect(curls[2]!.input).toContain("password=secret-value");
});

test("refuses a 500 after the password is sent, and names the status and the next step", async () => {
  const { curls, failure } = await signInWith([
    replied({ body: loginPage }),
    replied({ status: 500, body: "<p>Internal error</p>" }),
  ]);

  expect(failure?.message).toMatch(
    /HTTP 500 without the device login success page.*Start the sign-in again/,
  );
  expect(failure?.message).not.toContain("secret-value");
  expect(curls).toHaveLength(2);
});

test("does not count a 302 after the password as a granted code", async () => {
  const { failure } = await signInWith([
    replied({ body: loginPage }),
    replied({ status: 302 }),
  ]);

  expect(failure?.message).toMatch(
    /HTTP 302 without the device login success page/,
  );
});

test("does not count an empty 200 reply as a granted code", async () => {
  const { failure } = await signInWith([
    replied({ body: loginPage }),
    replied({ body: "" }),
  ]);

  expect(failure?.message).toMatch(
    /HTTP 200 without the device login success page/,
  );
});
