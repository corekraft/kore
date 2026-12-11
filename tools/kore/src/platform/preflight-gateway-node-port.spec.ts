import { beforeEach, describe, expect, test, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { fakeRepository } from "./platform-support.js";
import { gatewayNodePortProblems } from "./preflight-gateway-node-port.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
const reply = (value: unknown) =>
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(value));

const values = "infra/environments/vps/values/platform-config.yaml";

const vps = (features: Record<string, boolean> | undefined) =>
  fakeRepository(
    {
      name: "vps",
      provider: "managed",
      features,
      componentValues: { "kore-platform-config": [values] },
    },
    "/repo",
  );

beforeEach(() => {
  vi.mocked(readFile).mockReset();
});

describe("the internal Gateway node port guard", () => {
  test("a node port with host-published-ports off is refused, naming the key, the file and the flag", async () => {
    reply({
      gateway: { hostPublished: { nodePort: 30443 } },
    });
    const problems = await gatewayNodePortProblems(
      vps({ "host-published-ports": false }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]?.problem).toContain("gateway.hostPublished.nodePort");
    expect(problems[0]?.problem).toContain(values);
    expect(problems[0]?.fix).toContain("host-published-ports");
  });

  test("a Gateway Service node port with host-published-ports off is refused, naming the key, the file and the flag", async () => {
    reply({ gateway: { service: { nodePort: 30443 } } });
    const problems = await gatewayNodePortProblems(
      vps({ "host-published-ports": false }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]?.problem).toContain("gateway.service.nodePort");
    expect(problems[0]?.problem).toContain(values);
    expect(problems[0]?.fix).toContain("host-published-ports");
  });

  test("a Gateway Service type of NodePort with host-published-ports off is refused, naming the key, the file and the flag", async () => {
    reply({ gateway: { service: { type: "NodePort" } } });
    const problems = await gatewayNodePortProblems(
      vps({ "host-published-ports": false }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]?.problem).toContain("gateway.service.type");
    expect(problems[0]?.problem).toContain(values);
    expect(problems[0]?.fix).toContain("host-published-ports");
  });

  test("a node port with host-published-ports not declared is refused", async () => {
    reply({
      gateway: { hostPublished: { nodePort: 30443 } },
    });
    expect(await gatewayNodePortProblems(vps(undefined))).toHaveLength(1);
  });

  test("a node port with host-published-ports on passes", async () => {
    reply({
      gateway: { hostPublished: { nodePort: 30443 } },
    });
    expect(
      await gatewayNodePortProblems(vps({ "host-published-ports": true })),
    ).toEqual([]);
  });

  test("no node port set passes with the flag off", async () => {
    reply({ gateway: { port: 443 } });
    expect(
      await gatewayNodePortProblems(vps({ "host-published-ports": false })),
    ).toEqual([]);
  });
});

describe("the internal Gateway node port guard reads its values file", () => {
  test("a values file that does not exist is named with the fix", async () => {
    vi.mocked(readFile).mockRejectedValue(
      Object.assign(new Error("gone"), { code: "ENOENT" }),
    );
    const problems = await gatewayNodePortProblems(
      vps({ "host-published-ports": false }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]?.problem).toContain(values);
    expect(problems[0]?.problem).toContain("does not exist");
    expect(problems[0]?.fix).toContain(values);
  });

  test("a values file that is not valid JSON is named with the fix", async () => {
    vi.mocked(readFile).mockResolvedValue("{ nope");
    const problems = await gatewayNodePortProblems(
      vps({ "host-published-ports": false }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]?.problem).toContain(values);
    expect(problems[0]?.problem).toContain("not valid JSON");
    expect(problems[0]?.fix).toContain(values);
  });

  test("an unexpected read error is rethrown", async () => {
    vi.mocked(readFile).mockRejectedValue(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    await expect(
      gatewayNodePortProblems(vps({ "host-published-ports": false })),
    ).rejects.toThrow("denied");
  });
});
