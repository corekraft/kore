import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

describe("the vps overlay values", () => {
  test("the internal Gateway is a NodePort Service on 30443", () => {
    const real = resolve(__dirname, "../../../../", values);
    const parsed = JSON.parse(readFileSync(real, "utf8")) as {
      gateway: { service: { type: string; nodePort: number } };
    };
    expect(parsed.gateway.service).toEqual({
      type: "NodePort",
      nodePort: 30443,
    });
  });
});

describe("the internal Gateway node port guard", () => {
  test("a node port with host-published-ports off is refused, naming the key, the file and the flag", async () => {
    reply({
      gateway: { service: { type: "NodePort", nodePort: 30443 } },
    });
    const problems = await gatewayNodePortProblems(
      vps({ "host-published-ports": false }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]?.problem).toContain("gateway.service.nodePort");
    expect(problems[0]?.problem).toContain(values);
    expect(problems[0]?.fix).toContain("host-published-ports");
  });

  test("a node port with host-published-ports not declared is refused", async () => {
    reply({
      gateway: { service: { nodePort: 30443 } },
    });
    expect(await gatewayNodePortProblems(vps(undefined))).toHaveLength(1);
  });

  test("a node port with host-published-ports on passes", async () => {
    reply({
      gateway: { service: { type: "NodePort", nodePort: 30443 } },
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
