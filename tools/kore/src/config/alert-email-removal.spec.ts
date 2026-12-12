import { expect, test } from "vitest";
import { alertEmailWarnings, refuseAlertRemoval } from "./alert-email.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";

const address = "ops@example.invalid";
const portal = { "platform-portal": true };
const keep = { "platform-alert-keep": true };
const operatorEnv: NodeJS.ProcessEnv = { KORE_ALERT_EMAIL_ADDRESSES: address };
const todaysWarning =
  "alerts have no contact point: set KORE_ALERT_EMAIL_ADDRESSES (and KORE_ALERT_SMTP_HOST, KORE_ALERT_SMTP_PORT, KORE_ALERT_SMTP_FROM) in the shell that runs kore, then stream the SMTP login with kore secrets smtp; the address is never committed (the repository is public); until then the default alerts show only in Grafana";

const keepOn = fakeEnvironment({ features: { ...portal, ...keep } });
const keepOff = fakeEnvironment({ features: portal });

function thrownBy(attempt: () => void): string {
  try {
    attempt();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("expected the refusal to throw, but it returned");
}

test("refuses the removal with the flag off, and names the flag and the way out", () => {
  const message = thrownBy(() => refuseAlertRemoval(keepOff, {}));
  expect(message).toContain("platform-alert-keep");
  expect(message).toContain("drop the option");
});

test("refuses the removal with the flag on while an address comes from the operator's shell, naming the variable and never the address", () => {
  const message = thrownBy(() => refuseAlertRemoval(keepOn, operatorEnv));
  expect(message).toContain("KORE_ALERT_EMAIL_ADDRESSES");
  expect(message).not.toContain(address);
});

test("refuses the removal with the flag on while an address is set in the overlay, naming the key and never the address", () => {
  const environment = fakeEnvironment({
    features: { ...portal, ...keep },
    alertEmail: { addresses: [address] },
  });
  const message = thrownBy(() => refuseAlertRemoval(environment, {}));
  expect(message).toContain("environment.alertEmail.addresses");
  expect(message).not.toContain(address);
});

test("allows the removal with the flag on and no address set", () => {
  expect(() => refuseAlertRemoval(keepOn, {})).not.toThrow();
});

test("keeps today's warning text while the alert flag is off", () => {
  expect(
    alertEmailWarnings(fakeRepository({ environment: keepOff }), {}),
  ).toEqual([todaysWarning]);
});

test("with the flag on and no address, the warning says the live grafana release keeps its delivery and names the remove option, and never says there is no contact point", () => {
  const [warning] = alertEmailWarnings(
    fakeRepository({ environment: keepOn }),
    {},
  );
  expect(warning).toContain("live grafana release");
  expect(warning).toContain("--remove-alert-delivery");
  expect(warning).not.toContain("no contact point");
});

test("gives no warning when the portal flag is off, or an address is set, with the alert flag on or off", () => {
  const alerts = { addresses: [address] };
  const warn = (environment: ReturnType<typeof fakeEnvironment>, env = {}) =>
    alertEmailWarnings(fakeRepository({ environment }), env);
  expect(warn(fakeEnvironment({ features: keep }))).toEqual([]);
  expect(warn(keepOn, operatorEnv)).toEqual([]);
  expect(
    warn(fakeEnvironment({ features: portal, alertEmail: alerts })),
  ).toEqual([]);
  expect(
    warn(
      fakeEnvironment({ features: { ...portal, ...keep }, alertEmail: alerts }),
    ),
  ).toEqual([]);
});
