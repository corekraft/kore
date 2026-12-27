import { expect, test } from "vitest";
import { domainAnswer } from "./domain-answer.js";

const knownDomains = ["kore-api", "identity", "agent-runtime"];

test("accepts a request whose domain is one of the known domains", () => {
  expect(
    domainAnswer({ member: "orders", domain: "identity" }, knownDomains),
  ).toEqual({ kind: "accepted" });
});

test("accepts a request that names no domain", () => {
  expect(domainAnswer({ member: "orders" }, knownDomains)).toEqual({
    kind: "accepted",
  });
});

test("refuses an unknown domain, and names the slug, the sorted domains and the next step", () => {
  expect(
    domainAnswer({ member: "orders", domain: "billing" }, knownDomains),
  ).toEqual({
    kind: "refused",
    reason:
      "Unknown domain billing. The domains are: agent-runtime, identity, kore-api.",
    nextStep:
      "Set spec.domain in infra/services/orders.yaml to one of these domains, then deploy again. The running version stays.",
  });
});

test("names none as the domains when no domain is known", () => {
  expect(domainAnswer({ member: "orders", domain: "billing" }, [])).toEqual({
    kind: "refused",
    reason: "Unknown domain billing. The domains are: none.",
    nextStep:
      "Set spec.domain in infra/services/orders.yaml to one of these domains, then deploy again. The running version stays.",
  });
});

test("leaves the order of the known domains it was given unchanged", () => {
  const given = ["kore-api", "identity"];

  domainAnswer({ member: "orders", domain: "billing" }, given);

  expect(given).toEqual(["kore-api", "identity"]);
});
