import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { approveSignIn, makeProofPerson } from "./proof-person.js";

interface Call {
  command: string;
  args: readonly string[];
  input: string;
}

function recording(replies: string[] = []) {
  const calls: Call[] = [];
  const runner: Runner = {
    run: (command, args, options) => {
      calls.push({ command, args, input: String(options?.input ?? "") });
      const stdout = command === "curl" ? (replies.shift() ?? "") : "";
      return Promise.resolve({ stdout, stderr: "", code: 0 });
    },
  };
  return { calls, runner };
}

const users = {
  create: (): Promise<string> => Promise.resolve("subject-of-the-person"),
};

const issuer = "https://keycloak.platform.kore.internal";
const devicePath = "/realms/platform/device";

const served = (body: string, address = `${issuer}${devicePath}`): string =>
  `${body}\n${address}`;

const loginPage =
  `<form id="kc-form-login" action="${issuer}/login?a=1&amp;b=2" method="post">` +
  '<input name="username"><input name="password" type="password"></form>';
const consentPage =
  `<form action="${issuer}/consent" method="POST">` +
  '<input type="hidden" name="code" value="consent-code">' +
  '<input name="accept" type="submit" value="Yes"></form>';
const consentButtonPage =
  `<form action="${issuer}/consent" method="POST">` +
  '<input type="hidden" name="code" value="consent-code">' +
  '<button type="submit" name="accept" value="Yes">Yes</button></form>';
const donePage = "<p>Device Login Successful</p>";

const signInFormAt = (action: string): string =>
  `<form action="${action}" method="post">` +
  '<input name="username"><input name="password" type="password"></form>';

async function madePerson() {
  const state = await mkdtemp(join(tmpdir(), "proof-person-"));
  const repository = await loadRepository("local");
  const made = recording();
  await makeProofPerson(repository, made.runner, users, state);
  const stored = JSON.parse(
    await readFile(join(state, "proof-person.json"), "utf8"),
  ) as { username: string; password: string };
  return { state, repository, made, stored };
}

test("gives the service the subject of the made-up person, and restarts it", async () => {
  const { made } = await madePerson();

  expect(JSON.parse(made.calls[0]!.input)).toMatchObject({
    kind: "ConfigMap",
    metadata: { name: "agent-runtime-person", namespace: "agent-runtime" },
    data: {
      "person-subject": "subject-of-the-person",
      "owner-login": "proof-person",
    },
  });
  expect(made.calls.map(({ args }) => args.slice(4, 6))).toEqual([
    ["apply", "--filename=-"],
    ["rollout", "restart"],
    ["rollout", "status"],
  ]);
  expect(made.calls.every(({ args }) => args[1] === "k3d-kore-local")).toBe(
    true,
  );
});

test("keeps the password only in a state file that its owner alone reads", async () => {
  const { state, made, stored } = await madePerson();

  expect(stored.password.length).toBeGreaterThanOrEqual(32);
  expect((await stat(join(state, "proof-person.json"))).mode & 0o777).toBe(
    0o600,
  );
  expect(JSON.stringify(made.calls)).not.toContain(stored.password);
});

test("signs the person in and grants the code, with the password on no command line", async () => {
  const { state, repository, stored } = await madePerson();
  const { calls, runner } = recording([
    served(loginPage),
    served(consentPage),
    served(donePage),
  ]);

  await approveSignIn(repository, runner, state, "ABCD-EFGH");

  expect(calls[0]!.input).toContain("/realms/platform/device?user_code=ABCD");
  expect(calls[1]!.input).toContain(`url = "${issuer}/login?a=1&b=2"`);
  expect(calls[1]!.input).toContain(`password=${stored.password}`);
  expect(calls[2]!.input).toContain(`url = "${issuer}/consent"`);
  expect(calls[2]!.input).toContain('data-urlencode = "code=consent-code"');
  expect(calls[2]!.input).toContain('data-urlencode = "accept=Yes"');
  expect(JSON.stringify(calls.map(({ args }) => args))).not.toContain(
    stored.password,
  );
});

test("sends the password to the Keycloak host when the sign-in form names only a path", async () => {
  const { state, repository, stored } = await madePerson();
  const { calls, runner } = recording([
    served(
      signInFormAt("/realms/platform/login-actions/authenticate?a=1&amp;b=2"),
    ),
    served(donePage),
  ]);

  await approveSignIn(repository, runner, state, "ABCD-EFGH");

  expect(calls[1]!.input).toContain(
    `url = "${issuer}/realms/platform/login-actions/authenticate?a=1&b=2"`,
  );
  expect(calls[1]!.input).toContain(`password=${stored.password}`);
});

test("resolves a sign-in form that names a relative path on the address of the page that holds it", async () => {
  const { state, repository } = await madePerson();
  const { calls, runner } = recording([
    served(signInFormAt("login-actions/authenticate?a=1&amp;b=2")),
    served(donePage),
  ]);

  await approveSignIn(repository, runner, state, "ABCD-EFGH");

  expect(calls[1]!.input).toContain(
    `url = "${issuer}/realms/platform/login-actions/authenticate?a=1&b=2"`,
  );
});

test("grants the code when the consent form names only a path", async () => {
  const { state, repository } = await madePerson();
  const { calls, runner } = recording([
    served(loginPage),
    served(
      consentPage.replace(
        /action="[^"]*"/,
        'action="/realms/platform/consent"',
      ),
    ),
    served(donePage),
  ]);

  await approveSignIn(repository, runner, state, "ABCD-EFGH");

  expect(calls[2]!.input).toContain(
    `url = "${issuer}/realms/platform/consent"`,
  );
  expect(calls[2]!.input).toContain('data-urlencode = "accept=Yes"');
});

test("grants the code when the consent is a button element and no submit input", async () => {
  const { state, repository } = await madePerson();
  const { calls, runner } = recording([
    served(loginPage),
    served(consentButtonPage),
    served(donePage),
  ]);

  await approveSignIn(repository, runner, state, "ABCD-EFGH");

  expect(calls[2]!.input).toContain(`url = "${issuer}/consent"`);
  expect(calls[2]!.input).toContain('data-urlencode = "code=consent-code"');
  expect(calls[2]!.input).toContain('data-urlencode = "accept=Yes"');
});

test.each([
  "https://other.example/login",
  "//other.example/login",
  "http://keycloak.platform.kore.internal/login",
  "https://keycloak.platform.kore.internal:8443/login",
  "https://keycloak.platform.kore.internal.other.example/login",
])("sends no password to a sign-in form at %s", async (action) => {
  const { state, repository } = await madePerson();
  const { calls, runner } = recording([
    served(signInFormAt(action)),
    served(donePage),
  ]);

  await expect(
    approveSignIn(repository, runner, state, "ABCD-EFGH"),
  ).rejects.toThrow(
    /not https:\/\/keycloak\.platform\.kore\.internal\. Nothing was sent to it\./,
  );
  expect(calls).toHaveLength(1);
});

test("sends no consent to a consent form on another origin", async () => {
  const { state, repository } = await madePerson();
  const { calls, runner } = recording([
    served(loginPage),
    served(consentPage.replace(issuer, "https://other.example")),
  ]);

  await expect(
    approveSignIn(repository, runner, state, "ABCD-EFGH"),
  ).rejects.toThrow(
    /not https:\/\/keycloak\.platform\.kore\.internal\. Nothing was sent to it\./,
  );
  expect(calls).toHaveLength(2);
});

test("opens the verification address when it is on the origin of the issuer", async () => {
  const { state, repository } = await madePerson();
  const { calls, runner } = recording([
    served(signInFormAt("/login"), `${issuer}/realms/other/device`),
    served(donePage),
  ]);

  await approveSignIn(
    repository,
    runner,
    state,
    "ABCD-EFGH",
    `${issuer}/realms/other/device`,
  );

  expect(calls[0]!.input).toContain(
    `url = "${issuer}/realms/other/device?user_code=ABCD-EFGH"`,
  );
  expect(calls[1]!.input).toContain(`url = "${issuer}/login"`);
});

test("sends no request to a verification address on another origin", async () => {
  const { state, repository } = await madePerson();
  const { calls, runner } = recording([served(donePage)]);

  await expect(
    approveSignIn(
      repository,
      runner,
      state,
      "ABCD-EFGH",
      "https://other.example/realms/platform/device",
    ),
  ).rejects.toThrow(
    /not https:\/\/keycloak\.platform\.kore\.internal\. Nothing was sent to it\./,
  );
  expect(calls).toHaveLength(0);
});

test("keeps the password and the user code out of every error message", async () => {
  const { state, repository, stored } = await madePerson();
  const scenarios: string[][] = [
    [served("<p>Invalid code</p>")],
    [served(loginPage), served(loginPage)],
    [served(signInFormAt("https://other.example/login"))],
  ];

  for (const replies of scenarios) {
    const failure = await approveSignIn(
      repository,
      recording(replies).runner,
      state,
      "ABCD-EFGH",
    ).then(
      () => undefined,
      (error: unknown) => error as Error,
    );

    expect(failure).toBeInstanceOf(Error);
    expect(failure!.message).not.toContain(stored.password);
    expect(failure!.message).not.toContain("ABCD-EFGH");
  }
});

test.each([
  [
    [served("<p>Invalid code</p>")],
    /no sign-in form .* Start the sign-in again/,
  ],
  [[served(loginPage), served(loginPage)], /refused the made-up person.*make/],
])("says what to do when the pages are %j", async (replies, message) => {
  const { state, repository } = await madePerson();

  await expect(
    approveSignIn(repository, recording(replies).runner, state, "ABCD-EFGH"),
  ).rejects.toThrow(message);
});
