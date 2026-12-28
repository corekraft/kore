import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { commitLineOf, platformServicesOf } from "./platform-services.js";
import {
  checkoutWith,
  CHECKOUT_COMPONENTS,
  COMMIT,
  COMPONENTS,
  ENVIRONMENT,
  ENVIRONMENT_JSON,
  gitAt,
  HEALTHY,
  ROOT,
} from "./platform-services-fixtures.js";

const CHECKOUT_NAMES = JSON.stringify({
  components: [
    {
      name: "kore-storage",
      displayName: "Storage",
    },
    {
      name: "metrics-server",
      displayName: "Metrics",
    },
    { name: "argocd", displayName: "Delivery (Argo CD)" },
    { name: "agentgateway", displayName: "" },
  ],
});

describe("platformServicesOf lists each component that runs a workload at the commit", () => {
  it("lists each component whose readiness names a deployment, statefulset or daemonset, with the flag it is off for", async () => {
    const { runner } = gitAt(HEALTHY);

    expect(
      await platformServicesOf(
        { commit: COMMIT, runner, fs: checkoutWith(undefined).fs },
        ROOT,
      ),
    ).toEqual({
      ok: true,
      commit: COMMIT,
      services: [
        { name: "oci-registry", label: "oci-registry", offFlag: undefined },
        {
          name: "metrics-server",
          label: "metrics-server",
          offFlag: "autoscaling-defaults",
        },
        { name: "argocd", label: "argocd", offFlag: undefined },
        {
          name: "agentgateway",
          label: "agentgateway",
          offFlag: "ingress-agentgateway",
        },
      ],
    });
  });
});

describe("platformServicesOf marks a component off only when its feature flag is not true at the commit", () => {
  it("gives the flag name for a component whose flag is false or missing in the environment", async () => {
    const { runner } = gitAt(HEALTHY);

    const read = await platformServicesOf(
      { commit: COMMIT, runner, fs: checkoutWith(undefined).fs },
      ROOT,
    );

    expect(read).toMatchObject({
      ok: true,
      services: expect.arrayContaining([
        {
          name: "metrics-server",
          label: "metrics-server",
          offFlag: "autoscaling-defaults",
        },
        {
          name: "agentgateway",
          label: "agentgateway",
          offFlag: "ingress-agentgateway",
        },
      ]),
    });
  });

  it("gives no flag for a component whose flag is true in the environment", async () => {
    const { runner } = gitAt(HEALTHY);

    const read = await platformServicesOf(
      { commit: COMMIT, runner, fs: checkoutWith(undefined).fs },
      ROOT,
    );

    expect(read).toMatchObject({
      ok: true,
      services: expect.arrayContaining([
        { name: "argocd", label: "argocd", offFlag: undefined },
      ]),
    });
  });
});

describe("platformServicesOf reads the components and the features at the commit", () => {
  it("runs git show of the components and of the environment at the commit, from the repository root", async () => {
    const { runner, run } = gitAt(HEALTHY);

    await platformServicesOf(
      { commit: COMMIT, runner, fs: checkoutWith(undefined).fs },
      ROOT,
    );

    expect(run.mock.calls).toEqual([
      ["git", ["show", `${COMMIT}:${COMPONENTS}`], { cwd: ROOT }],
      ["git", ["show", `${COMMIT}:${ENVIRONMENT}`], { cwd: ROOT }],
    ]);
  });
});

describe("platformServicesOf names a component by its displayName from the checkout's catalog", () => {
  it("labels a component with a displayName as the display name, a middle dot, and the catalog name", async () => {
    const { runner } = gitAt(HEALTHY);
    const checkout = checkoutWith(CHECKOUT_NAMES);

    const read = await platformServicesOf(
      { commit: COMMIT, runner, fs: checkout.fs },
      ROOT,
    );

    expect(read).toMatchObject({
      ok: true,
      services: expect.arrayContaining([
        expect.objectContaining({
          name: "metrics-server",
          label: "Metrics · metrics-server",
        }),
        expect.objectContaining({
          name: "argocd",
          label: "Delivery (Argo CD) · argocd",
        }),
      ]),
    });
    expect(checkout.readFile.mock.calls).toEqual([[CHECKOUT_COMPONENTS]]);
  });

  it("keeps the catalog name for a component without a displayName, and for an empty one", async () => {
    const { runner } = gitAt(HEALTHY);

    const read = await platformServicesOf(
      { commit: COMMIT, runner, fs: checkoutWith(CHECKOUT_NAMES).fs },
      ROOT,
    );

    expect(read).toMatchObject({
      ok: true,
      services: expect.arrayContaining([
        expect.objectContaining({
          name: "oci-registry",
          label: "oci-registry",
        }),
        expect.objectContaining({
          name: "agentgateway",
          label: "agentgateway",
        }),
      ]),
    });
  });

  it("keeps the catalog name when the checkout has no catalog file", async () => {
    const { runner } = gitAt(HEALTHY);

    const read = await platformServicesOf(
      { commit: COMMIT, runner, fs: checkoutWith(undefined).fs },
      ROOT,
    );

    expect(read).toMatchObject({
      ok: true,
      services: expect.arrayContaining([
        expect.objectContaining({
          name: "oci-registry",
          label: "oci-registry",
        }),
      ]),
    });
  });
});

describe("commitLineOf names the commit and the read time", () => {
  it("gives the first 8 characters of the commit and the UTC day and time of the read", () => {
    expect(commitLineOf(COMMIT, "2026-12-28T02:51:00.000Z")).toBe(
      "Platform as declared at commit d4e9e2cc, read 12-28 02:51Z",
    );
  });
});

describe("platformServicesOf leaves the platform services out with a notice that names the fix", () => {
  it("gives no notice, and runs no git, when no commit is given", async () => {
    const { runner, run } = gitAt(HEALTHY);

    expect({
      unset: await platformServicesOf(
        { commit: undefined, runner, fs: checkoutWith(undefined).fs },
        ROOT,
      ),
      empty: await platformServicesOf(
        { commit: "", runner, fs: checkoutWith(undefined).fs },
        ROOT,
      ),
      gitCalls: run.mock.calls.length,
    }).toEqual({
      unset: { ok: false },
      empty: { ok: false },
      gitCalls: 0,
    });
  });

  it("refuses a value that is not a full 40 character lowercase commit, without running git", async () => {
    const { runner, run } = gitAt(HEALTHY);

    expect({
      read: await platformServicesOf(
        { commit: "main", runner, fs: checkoutWith(undefined).fs },
        ROOT,
      ),
      gitCalls: run.mock.calls.length,
    }).toEqual({
      read: {
        ok: false,
        notice:
          "The platform services are left out, because --platform-commit does not hold a full 40 character commit of lowercase hex. Pass the full commit that kore-nonprod runs, then run the command again. The other services are not affected.",
      },
      gitCalls: 0,
    });
  });

  it("names the fetch when git cannot read a record at the commit, with git's own message, and prints no record content", async () => {
    const { runner } = gitAt({ [ENVIRONMENT]: ENVIRONMENT_JSON });

    const read = await platformServicesOf(
      { commit: COMMIT, runner, fs: checkoutWith(undefined).fs },
      ROOT,
    );

    expect(read).toEqual({
      ok: false,
      notice: `The platform services are left out, because the records of commit ${COMMIT} cannot be read: git could not read ${COMPONENTS} at that commit: fatal: path '${COMPONENTS}' does not exist in '${COMMIT}'. Fetch the commit with git fetch --depth=1 origin ${COMMIT}, then run the command again. The other services are not affected.`,
    });
    expect(JSON.stringify(read)).not.toContain("oci-registry");
  });

  it("names the record that is not a JSON record with the list it needs", async () => {
    const { runner } = gitAt({
      [COMPONENTS]: "{ not json",
      [ENVIRONMENT]: ENVIRONMENT_JSON,
    });

    expect(
      await platformServicesOf(
        { commit: COMMIT, runner, fs: checkoutWith(undefined).fs },
        ROOT,
      ),
    ).toEqual({
      ok: false,
      notice: `The platform services are left out, because the records of commit ${COMMIT} cannot be read: ${COMPONENTS} is not a JSON record with the list it needs. Pass a commit whose record is valid, then run the command again. The other services are not affected.`,
    });
  });
});

describe("platformServicesOf gives git's own message for each git failure, not one fixed reason", () => {
  it("gives git's message for a failure other than a missing path, not the reason that the path is missing", async () => {
    const run = vi.fn<Runner["run"]>(async () => ({
      stdout: "",
      stderr: `fatal: bad object ${COMMIT}\n`,
      code: 128,
    }));

    const read = await platformServicesOf(
      {
        commit: COMMIT,
        runner: { run } as Runner,
        fs: checkoutWith(undefined).fs,
      },
      ROOT,
    );

    expect(read).toEqual({
      ok: false,
      notice: `The platform services are left out, because the records of commit ${COMMIT} cannot be read: git could not read ${COMPONENTS} at that commit: fatal: bad object ${COMMIT}. Fetch the commit with git fetch --depth=1 origin ${COMMIT}, then run the command again. The other services are not affected.`,
    });
  });
});
