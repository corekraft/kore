import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaRepository } from "../idea/index.js";
import type { Clock, FileSystem } from "../runtime/index.js";
import { proofEnvironments } from "./proof-names-switch.js";
import { FlagError, type Overlay } from "./overlay.js";
import { readOverlays } from "./read-overlays.js";
import { findProof } from "./proof.js";
import {
  proofAudit,
  unprovenFlags,
  unprovenLine,
  vpsLine,
  vpsUnprovenFlags,
  waivedLine,
} from "./audit.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("../idea/index.js");
vi.mock("./proof-names-switch.js");
vi.mock("./read-overlays.js");
vi.mock("./proof.js");
vi.mock("./clearance.js");
vi.mock("./measurement.js", () => ({ measuringRule: async () => () => false }));

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };

function overlayFor(
  environment: string,
  features: Record<string, boolean>,
  production = false,
): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features,
    production,
  };
}

function overlays(byEnvironment: Record<string, Overlay>): void {
  vi.mocked(readOverlays).mockResolvedValue(Object.values(byEnvironment));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(proofEnvironments).mockImplementation((_fs, _root, overlay) =>
    Promise.resolve(overlay.environment),
  );
  vi.mocked(findProof).mockResolvedValue(undefined);
});

describe("unprovenFlags", () => {
  it("lists a flag that is on without a verification outcome", async () => {
    overlays({ local: overlayFor("local", { "ingress-agentgateway": true }) });
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "ingress-agentgateway",
        environment: "local",
        path: "infra/environments/local/environment.yaml",
        production: false,
      },
    ]);
  });

  it("passes a flag that is on with a proof", async () => {
    overlays({ local: overlayFor("local", { "ingress-agentgateway": true }) });
    vi.mocked(findProof).mockResolvedValue({
      idea: "0001",
      path: "docs/ideas/0001.md",
      source: "live-run",
    });
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("looks for proof only for flags that are on", async () => {
    overlays({
      local: overlayFor("local", { off: false, "on-flag": true }),
    });
    await unprovenFlags(fs, clock, BASE);
    expect(
      vi.mocked(findProof).mock.calls.map((call) => call.slice(1, 3)),
    ).toEqual([["on-flag", "local"]]);
  });

  it("checks every environment and lists each one's unproven flags in order", async () => {
    overlays({
      local: overlayFor("local", { a: true }),
      "managed-example": overlayFor("managed-example", { b: true }),
    });
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "a",
        environment: "local",
        path: "infra/environments/local/environment.yaml",
        production: false,
      },
      {
        flag: "b",
        environment: "managed-example",
        path: "infra/environments/managed-example/environment.yaml",
        production: false,
      },
    ]);
  });

  it("reads proof from a repository on the given file system, clock and base", async () => {
    overlays({});
    await unprovenFlags(fs, clock, BASE);
    expect(IdeaRepository).toHaveBeenCalledWith(fs, clock, BASE);
  });

  it("returns nothing when there are no environments", async () => {
    overlays({});
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
    expect(readOverlays).toHaveBeenCalledWith(fs, BASE);
  });

  it("lets an unreadable overlay fail the audit rather than pass it", async () => {
    vi.mocked(readOverlays).mockRejectedValue(new FlagError("bad overlay"));
    await expect(unprovenFlags(fs, clock, BASE)).rejects.toThrow("bad overlay");
  });
});

describe("unprovenLine", () => {
  it("names the flag, environment and overlay, and the command that activates it", () => {
    expect(
      unprovenLine({
        flag: "ingress-agentgateway",
        environment: "local",
        path: "infra/environments/local/environment.yaml",
      }),
    ).toBe(
      "Flag ingress-agentgateway is on in local (infra/environments/local/environment.yaml) with no verification outcome. Set it back to false, then turn it on with `harness flag activate ingress-agentgateway --environment local` once a live run is recorded.",
    );
  });

  it("says an owner waiver does not count in a production environment, and names the live run required", () => {
    expect(
      unprovenLine({
        flag: "ingress-agentgateway",
        environment: "vps",
        path: "infra/environments/vps/environment.yaml",
        production: true,
      }),
    ).toBe(
      "Flag ingress-agentgateway is on in vps (infra/environments/vps/environment.yaml) with no live-run verification outcome. An owner waiver does not count in a production environment (ADR 0147). Set it back to false, then turn it on with `harness flag activate ingress-agentgateway --environment vps` once a live run is recorded.",
    );
  });
});

describe("proofAudit", () => {
  it("lists a flag proven by an owner waiver apart from the unproven ones, naming the idea", async () => {
    overlays({
      local: overlayFor("local", { waived: true, bare: true, live: true }),
    });
    vi.mocked(findProof).mockImplementation((_repo, flag) =>
      Promise.resolve(
        flag === "bare"
          ? undefined
          : {
              idea: "0027",
              path: "docs/ideas/0027-proof.md",
              source: flag === "waived" ? "owner-waiver" : "live-run",
            },
      ),
    );
    expect(await proofAudit(fs, clock, BASE)).toEqual({
      unproven: [
        {
          flag: "bare",
          environment: "local",
          path: "infra/environments/local/environment.yaml",
          production: false,
        },
      ],
      waived: [
        {
          flag: "waived",
          environment: "local",
          path: "infra/environments/local/environment.yaml",
          idea: "0027",
          proof: "docs/ideas/0027-proof.md",
        },
      ],
      measuring: [],
    });
  });

  it("reports no waiver when every flag that is on has a live run", async () => {
    overlays({ local: overlayFor("local", { a: true }) });
    vi.mocked(findProof).mockResolvedValue({
      idea: "0001",
      path: "docs/ideas/0001.md",
      source: "live-run",
    });
    expect((await proofAudit(fs, clock, BASE)).waived).toEqual([]);
  });
});

describe("proofAudit in a production environment (ADR 0147)", () => {
  it("asks each environment's proof with its production mark, so vps refuses a waiver", async () => {
    overlays({
      local: overlayFor("local", { on: true }),
      vps: overlayFor("vps", { on: true }, true),
    });
    await proofAudit(fs, clock, BASE);
    expect(
      vi.mocked(findProof).mock.calls.map((call) => [call[2], call[4]]),
    ).toEqual([
      ["local", false],
      ["vps", true],
    ]);
  });

  it("lists a production flag that rests on an owner waiver as unproven, not waived", async () => {
    overlays({ vps: overlayFor("vps", { waived: true }, true) });
    vi.mocked(findProof).mockResolvedValue(undefined);
    expect(await proofAudit(fs, clock, BASE)).toEqual({
      unproven: [
        {
          flag: "waived",
          environment: "vps",
          path: "infra/environments/vps/environment.yaml",
          production: true,
        },
      ],
      waived: [],
      measuring: [],
    });
  });
});

describe("waivedLine", () => {
  it("says the flag rests on an owner waiver and not on a live run", () => {
    expect(
      waivedLine({
        flag: "automatic-revert",
        environment: "local",
        path: "infra/environments/local/environment.yaml",
        idea: "0044",
        proof: "docs/ideas/0044-proof.md",
      }),
    ).toBe(
      "Flag automatic-revert is on in local (infra/environments/local/environment.yaml) under an owner waiver, not a live run: docs/ideas/0044-proof.md.",
    );
  });
});

describe("vpsUnprovenFlags", () => {
  const VPS_OVERLAY = "infra/environments/vps/environment.yaml";

  it("lists a flag that is on in vps with no outcome", async () => {
    overlays({
      vps: overlayFor("vps", { openbao: true, "other-flag": false }),
    });
    expect(await vpsUnprovenFlags(fs, clock, BASE)).toEqual([
      { flag: "openbao", environment: "vps", path: VPS_OVERLAY },
    ]);
  });

  it("lists a vps flag that rests on an owner waiver, because a waiver never proves vps", async () => {
    overlays({ vps: overlayFor("vps", { waived: true }) });
    vi.mocked(findProof).mockResolvedValue({
      idea: "0044",
      path: "docs/ideas/0044-proof.md",
      source: "owner-waiver",
    });
    expect(await vpsUnprovenFlags(fs, clock, BASE)).toEqual([
      { flag: "waived", environment: "vps", path: VPS_OVERLAY },
    ]);
  });

  it("reports nothing when every true vps flag has a live-run outcome", async () => {
    overlays({ vps: overlayFor("vps", { a: true, b: true }) });
    vi.mocked(findProof).mockResolvedValue({
      idea: "0001",
      path: "docs/ideas/0001.md",
      source: "live-run",
    });
    expect(await vpsUnprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("ignores flags on in other environments, and looks for proof only in vps", async () => {
    overlays({
      local: overlayFor("local", { a: true }),
      vps: overlayFor("vps", { b: false }),
    });
    expect(await vpsUnprovenFlags(fs, clock, BASE)).toEqual([]);
    expect(findProof).not.toHaveBeenCalled();
  });
});

describe("vpsLine", () => {
  it("names the flag and vps, and says a live run is needed before the flag goes on", () => {
    expect(
      vpsLine({
        flag: "openbao",
        environment: "vps",
        path: "infra/environments/vps/environment.yaml",
      }),
    ).toBe(
      "Flag openbao is on in vps (infra/environments/vps/environment.yaml) with no live-run outcome. Set it back to false, then turn it on with `harness flag activate openbao --environment vps` once a live run is recorded.",
    );
  });
});

describe("proof lookup under the overlay's kubeContext", () => {
  it("looks for a vps flag's proof under the names the switch gives it, from the overlays already read", async () => {
    const vps = {
      ...overlayFor("vps", { "on-flag": true }, true),
      kubeContext: "kore-vps",
    };
    const local = overlayFor("local", {});
    overlays({ local, vps });
    vi.mocked(proofEnvironments).mockResolvedValue(["vps", "kore-vps"]);
    await unprovenFlags(fs, clock, BASE);
    expect(proofEnvironments).toHaveBeenCalledWith(fs, BASE, vps, [local, vps]);
    expect(
      vi.mocked(findProof).mock.calls.map((call) => call.slice(1, 3)),
    ).toEqual([["on-flag", ["vps", "kore-vps"]]]);
  });
});
