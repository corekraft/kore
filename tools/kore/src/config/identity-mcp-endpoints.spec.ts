import { expect, test } from "vitest";
import { mcpAgentComponents } from "./identity-mcp-endpoints.js";

test("a manifest with no agent component gives an empty list", () => {
  const manifest = {
    spec: {
      components: {
        billing: { access: "internal-user" },
        ledger: { access: ["internal-user", "public-user"] },
      },
    },
  };
  expect(mcpAgentComponents(manifest)).toEqual({ components: [], errors: [] });
});

test("a component with internal-agent and a component with public-agent are in the list", () => {
  const manifest = {
    spec: {
      components: {
        billing: { access: "internal-agent" },
        ledger: { access: "public-agent" },
      },
    },
  };
  expect(mcpAgentComponents(manifest).components).toEqual([
    { name: "billing", reach: "internal" },
    { name: "ledger", reach: "public" },
  ]);
});

test("a component with internal-user is not in the list", () => {
  const manifest = {
    spec: {
      components: {
        billing: { access: "internal-user" },
      },
    },
  };
  expect(mcpAgentComponents(manifest).components).toEqual([]);
});

test("a component whose access does not parse gives one error that names the component", () => {
  const manifest = {
    spec: {
      components: {
        billing: { access: "private-agent" },
      },
    },
  };
  const { errors } = mcpAgentComponents(manifest);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("spec.components.billing.access");
});

test("a component with no access is not in the list and gives no error", () => {
  const manifest = {
    spec: {
      components: {
        billing: {},
      },
    },
  };
  expect(mcpAgentComponents(manifest)).toEqual({ components: [], errors: [] });
});

test("the list comes back in the order of the component names", () => {
  const manifest = {
    spec: {
      components: {
        ledger: { access: "internal-agent" },
        billing: { access: "internal-agent" },
        catalog: { access: "internal-agent" },
      },
    },
  };
  expect(mcpAgentComponents(manifest).components.map((c) => c.name)).toEqual([
    "billing",
    "catalog",
    "ledger",
  ]);
});

test("a component with internal-agent and public-user has the reach internal", () => {
  const manifest = {
    spec: {
      components: {
        billing: { access: ["internal-agent", "public-user"] },
      },
    },
  };
  expect(mcpAgentComponents(manifest).components).toEqual([
    { name: "billing", reach: "internal" },
  ]);
});
