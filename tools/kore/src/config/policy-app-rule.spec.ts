import { expect, test } from "vitest";
import {
  appRuleRequestErrors,
  type AppRuleRequestContext,
} from "./policy-app-rule.js";

const services =
  (...names: string[]): AppRuleRequestContext["serviceRecords"] =>
  async () =>
    names.map((name) => ({ name, organization: "platform" }));

const context = (
  shippedFamilies: string[] = ["example-family"],
  names: string[] = ["undercurrent"],
): AppRuleRequestContext => ({
  serviceRecords: services(...names),
  shippedFamilies,
});

const valid = {
  requester: "app-undercurrent",
  sender: "sender: undercurrent dangerous-parts-lead (gh issue create)",
  families: ["example-family"],
  enforcement: "dryrun",
};

test("accepts a request from an app with a Service record, a shipped family and dryrun", async () => {
  expect(await appRuleRequestErrors(valid, context())).toEqual([]);
});

test("refuses a requester that names no Service record, and says the slug to write", async () => {
  expect(
    await appRuleRequestErrors(
      { ...valid, requester: "app-billing" },
      context(),
    ),
  ).toEqual([
    "requester app-billing names no Service record. Write requester as app- and the Service name, such as app-undercurrent, or add the Service record for it under infra/services.",
  ]);
});

test("refuses a request that carries a namespace field, and says Admission policy derives it", async () => {
  expect(
    await appRuleRequestErrors(
      { ...valid, namespace: "undercurrent" },
      context(),
    ),
  ).toEqual([
    "The app rule request names a namespace in namespace. Remove namespace: Admission policy derives the namespaces from the Service record and the tenant labels, so the request cannot set them.",
  ]);
});

test("refuses an empty families list, because empty means refuse all", async () => {
  expect(
    await appRuleRequestErrors({ ...valid, families: [] }, context()),
  ).toEqual([
    "families is empty, so Admission policy refuses every request. Name a family that Admission policy ships in families.",
  ]);
});

test("refuses a family that Admission policy does not ship, and lists the shipped ones", async () => {
  expect(
    await appRuleRequestErrors(
      { ...valid, families: ["new-family"] },
      context(["example-family"]),
    ),
  ).toEqual([
    "family new-family is not shipped by Admission policy, and a request cannot add one. Remove new-family from families. The shipped families are example-family.",
  ]);
});

test("refuses an enforcement other than dryrun, and says only Admission policy moves a rule to deny", async () => {
  expect(
    await appRuleRequestErrors({ ...valid, enforcement: "deny" }, context()),
  ).toEqual([
    "enforcement is deny, but a request accepts only dryrun. Set enforcement to dryrun. Only Admission policy moves a rule to deny, through a promotion record.",
  ]);
});

test("refuses a sender line that names another app than the requester", async () => {
  expect(
    await appRuleRequestErrors(
      {
        ...valid,
        sender: "sender: billing dangerous-parts-lead (gh issue create)",
      },
      context(),
    ),
  ).toEqual([
    "sender names app billing, but requester names app undercurrent. Set sender to sender: undercurrent <lane role> (<command>), with the role of the lane that files the request.",
  ]);
});

test("refuses a request that omits families, and names the field", async () => {
  const { families: _omitted, ...withoutFamilies } = valid;
  expect(await appRuleRequestErrors(withoutFamilies, context())).toEqual([
    "families must be a list of family names. Set families to the names of shipped families.",
  ]);
});

test("refuses a request that is not an object, and names the four fields", async () => {
  expect(await appRuleRequestErrors("app-undercurrent", context())).toEqual([
    "The app rule request must be an object with requester, sender, families and enforcement. Write it as one object with those four fields.",
  ]);
});

const labelRequest = (labels: unknown) => ({
  ...valid,
  families: ["app-required-labels"],
  parameters: { labels },
});
const labelContext = () => context(["app-required-labels"]);

test("accepts app-required-labels with one label key that no reserved prefix claims", async () => {
  expect(
    await appRuleRequestErrors(labelRequest(["team"]), labelContext()),
  ).toEqual([]);
});

test("refuses app-required-labels with no label key or more than five, and says the count to write", async () => {
  expect(await appRuleRequestErrors(labelRequest([]), labelContext())).toEqual([
    "labels holds 0 label keys, but app-required-labels takes 1 to 5. Set labels to between one and five label keys.",
  ]);
  expect(
    await appRuleRequestErrors(
      labelRequest(["a", "b", "c", "d", "e", "f"]),
      labelContext(),
    ),
  ).toEqual([
    "labels holds 6 label keys, but app-required-labels takes 1 to 5. Set labels to between one and five label keys.",
  ]);
});

test("refuses a label key that a reserved prefix claims, and names the key", async () => {
  const reserved = [
    "platform.kore.dev/tier",
    "kore.dev/app",
    "istio.io/rev",
    "gateway.networking.k8s.io/route",
    "node.kubernetes.io/role",
    "metrics.k8s.io/usage",
  ];
  for (const key of reserved) {
    expect(
      await appRuleRequestErrors(labelRequest([key]), labelContext()),
    ).toEqual([
      `label key ${key} has a reserved prefix. Admission policy keeps platform.kore.dev/, kore.dev/, istio.io/, gateway.networking.k8s.io/, *.kubernetes.io/ and *.k8s.io/ for itself. Remove ${key} from labels.`,
    ]);
  }
});

test("refuses the control-plane label key, and names it", async () => {
  expect(
    await appRuleRequestErrors(labelRequest(["control-plane"]), labelContext()),
  ).toEqual([
    "label key control-plane is refused. Remove control-plane from labels.",
  ]);
});
