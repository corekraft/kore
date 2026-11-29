import { expect, test, vi, beforeEach } from "vitest";
import { platformHelmArgs, type Environment } from "../config/index.js";
import { platformChartArgs } from "./platform-chart-args.js";

vi.mock("../config/index.js", () => ({
  platformHelmArgs: vi.fn(),
}));

// The overlay fields these units never read (registry, platform, secrets, telemetry) are left out.
const vps = {
  name: "vps",
  provider: "k3d",
  kubeContext: "k3d-kore-vps",
} as Environment;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(platformHelmArgs).mockReturnValue(["--set", "platform=true"]);
});

test("a component's platform arguments are the platform's for its environment, with the suborg and foreign names the repository holds", () => {
  expect(
    platformChartArgs(
      {
        environment: vps,
        suborgs: ["reference"],
        foreignNames: ["shop.example.org"],
      },
      { name: "kore-local-tls" },
    ),
  ).toEqual(["--set", "platform=true"]);
  expect(vi.mocked(platformHelmArgs)).toHaveBeenCalledWith(
    vps,
    "kore-local-tls",
    process.env,
    ["reference"],
    ["shop.example.org"],
  );
});

test("a repository with no suborgs and no foreign names hands the platform empty lists, not undefined", () => {
  platformChartArgs(
    { environment: vps, suborgs: undefined, foreignNames: undefined },
    { name: "kore-local-tls" },
  );
  expect(vi.mocked(platformHelmArgs)).toHaveBeenCalledWith(
    vps,
    "kore-local-tls",
    process.env,
    [],
    [],
  );
});
