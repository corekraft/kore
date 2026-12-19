import { beforeEach, expect, test, vi } from "vitest";
import {
  appRuleRequestErrors,
  type AppRuleRequestContext,
} from "./policy-app-rule.js";
import { renderAppRule } from "./policy-app-rule-render.js";

vi.mock("./policy-app-rule.js", () => ({
  appRuleRequestErrors: vi.fn(),
}));

const validatorErrors = vi.mocked(appRuleRequestErrors);

const request = {
  requester: "app-undercurrent",
  sender: "sender: undercurrent dangerous-parts-lead (gh issue create)",
  families: ["app-required-labels"],
  enforcement: "dryrun",
  match: { namespaces: ["undercurrent"] },
  parameters: { labels: ["team"] },
};

const context = (
  byApp: Record<string, string[]> = { undercurrent: ["undercurrent"] },
): AppRuleRequestContext => ({
  serviceRecords: async () => [
    { name: "undercurrent", organization: "platform" },
  ],
  appNamespaces: async (service) => byApp[service] ?? [],
  shippedFamilies: ["app-required-labels"],
});

beforeEach(() => {
  validatorErrors.mockReset();
  validatorErrors.mockResolvedValue([]);
});

test("renders one KoreAppRequiredLabels constraint for an accepted request", async () => {
  expect(await renderAppRule(request, context())).toEqual({
    errors: [],
    constraints: [
      {
        apiVersion: "constraints.gatekeeper.sh/v1beta1",
        kind: "KoreAppRequiredLabels",
        metadata: { name: "apprule-undercurrent-app-required-labels" },
        spec: {
          enforcementAction: "dryrun",
          match: {
            namespaces: ["undercurrent"],
            kinds: [
              { apiGroups: ["apps"], kinds: ["Deployment", "StatefulSet"] },
            ],
          },
          parameters: { labels: ["team"] },
        },
      },
    ],
  });
});

test("emits the dryrun action only, never enforce, warn or deny", async () => {
  const [constraint] = (await renderAppRule(request, context())).constraints;
  expect(constraint?.spec.enforcementAction).toBe("dryrun");
  const text = JSON.stringify(constraint);
  expect(text).not.toMatch(/"(enforce|warn|deny)"/);
});

test("checks the request with the validator before it renders anything", async () => {
  const ctx = context();
  await renderAppRule(request, ctx);
  expect(validatorErrors).toHaveBeenCalledWith(request, ctx);
});

test("refuses a request the validator refuses, and renders no constraint", async () => {
  validatorErrors.mockResolvedValue(["refused by the validator"]);
  expect(await renderAppRule(request, context())).toEqual({
    errors: ["refused by the validator"],
    constraints: [],
  });
});

test("takes the namespaces of the app from the lookup, not from the request", async () => {
  const [constraint] = (
    await renderAppRule(
      request,
      context({ undercurrent: ["undercurrent", "undercurrent-canary"] }),
    )
  ).constraints;
  expect(constraint?.spec.match.namespaces).toEqual([
    "undercurrent",
    "undercurrent-canary",
  ]);
});

test("copies the labels of the request into the parameters", async () => {
  const labelled = {
    ...request,
    parameters: { labels: ["team", "cost-centre"] },
  };
  const [constraint] = (await renderAppRule(labelled, context())).constraints;
  expect(constraint?.spec.parameters.labels).toEqual(["team", "cost-centre"]);
});

test("gives no output for an empty family list", async () => {
  expect(await renderAppRule({ ...request, families: [] }, context())).toEqual({
    errors: [],
    constraints: [],
  });
});

test("gives no output for a family other than app-required-labels", async () => {
  expect(
    await renderAppRule(
      { ...request, families: ["example-family"] },
      context(),
    ),
  ).toEqual({ errors: [], constraints: [] });
});

test("refuses labels that are not a list of keys, even when the validator accepts the request", async () => {
  expect(
    await renderAppRule(
      { ...request, parameters: { labels: "team" } },
      context(),
    ),
  ).toEqual({
    errors: [
      "labels must be a list of 1 to 5 label keys. Set parameters.labels to that list.",
    ],
    constraints: [],
  });
});

test("refuses an app that owns no namespace, and says what to add", async () => {
  expect(await renderAppRule(request, context({}))).toEqual({
    errors: [
      "app undercurrent owns no namespace, so a rule would reach every namespace. Give app undercurrent a namespace before its rule is rendered.",
    ],
    constraints: [],
  });
});
