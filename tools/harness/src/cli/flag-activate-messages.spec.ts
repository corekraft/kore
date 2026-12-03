import { describe, expect, it } from "vitest";
import { noOutcomeMessage } from "./flag-activate-messages.js";

const FLAG = "ingress-agentgateway";
const record = (environment: string) =>
  `harness outcome record --idea <number> --kind verification --source live-run --result confirmed --flag ${FLAG} --environment ${environment} --evidence <run> --summary <text>`;

describe("noOutcomeMessage in a production environment (ADR 0147)", () => {
  const overlay = {
    path: "infra/environments/vps/environment.yaml",
    production: true,
  };

  it("says a live run is required, names the overlay left unchanged, and gives the record command", () => {
    expect(noOutcomeMessage(FLAG, "vps", overlay)).toBe(
      `No verification outcome records a live run of ${FLAG} in vps, so infra/environments/vps/environment.yaml is unchanged. Prove it live, then run \`${record("vps")}\`.`,
    );
  });

  it("never offers an owner waiver, because a production environment does not accept one", () => {
    const message = noOutcomeMessage(FLAG, "vps", overlay);
    expect(message).not.toContain("owner waiver");
    expect(message).not.toContain("--source owner-waiver");
  });
});

describe("noOutcomeMessage in a local environment", () => {
  const overlay = { path: "infra/environments/local/environment.yaml" };

  it("names a live run or an owner waiver, gives the record command, and offers the waiver", () => {
    expect(noOutcomeMessage(FLAG, "local", overlay)).toBe(
      `No verification outcome records a live run or an owner waiver of ${FLAG} in local, so infra/environments/local/environment.yaml is unchanged. Prove it live, then run \`${record("local")}\`. Or, when the owner has waived the live run in a GitHub comment, use \`--source owner-waiver --evidence <comment url>\`.`,
    );
  });

  it("offers the owner waiver for an overlay that is not marked production", () => {
    const message = noOutcomeMessage(FLAG, "local", {
      ...overlay,
      production: false,
    });
    expect(message).toContain("--source owner-waiver --evidence <comment url>");
  });
});

describe("noOutcomeMessage when the clearance flag is on (ADR 0188)", () => {
  const overlay = {
    path: "infra/environments/managed-example/environment.yaml",
  };
  const clearance = `harness outcome record --idea <number> --kind verification --source release-gate-clearance --result confirmed --flag ${FLAG} --environment local --evidence <run> --summary <text>`;

  it("names the clearance of local proof and the command that records it", () => {
    expect(noOutcomeMessage(FLAG, "managed-example", overlay, true)).toContain(
      `A release-gate clearance of local proof counts too: once local proof of ${FLAG} is recorded, run \`${clearance}\`.`,
    );
  });

  it("is unchanged while the clearance flag is off", () => {
    expect(noOutcomeMessage(FLAG, "managed-example", overlay, false)).toBe(
      noOutcomeMessage(FLAG, "managed-example", overlay),
    );
  });
});

describe("noOutcomeMessage while proof-provenance is on (ADR 0089)", () => {
  const overlay = {
    path: "infra/environments/vps/environment.yaml",
    production: true,
  };

  it("adds --path to the live-run record command, which a flag live run needs", () => {
    expect(noOutcomeMessage(FLAG, "vps", overlay, false, true)).toBe(
      `No verification outcome records a live run of ${FLAG} in vps, so infra/environments/vps/environment.yaml is unchanged. Prove it live, then run \`${record("vps")} --path <flagged path>\`.`,
    );
  });

  it("adds --path to the live-run record command in a local environment too", () => {
    const message = noOutcomeMessage(
      FLAG,
      "local",
      { path: "infra/environments/local/environment.yaml" },
      false,
      true,
    );
    expect(message).toContain(`${record("local")} --path <flagged path>\``);
  });

  it("leaves the record command unchanged while proof-provenance is off", () => {
    expect(noOutcomeMessage(FLAG, "vps", overlay, false, false)).toBe(
      noOutcomeMessage(FLAG, "vps", overlay),
    );
  });

  it("never adds --path to the release-gate clearance command, which is not a live run", () => {
    const clearance = `harness outcome record --idea <number> --kind verification --source release-gate-clearance --result confirmed --flag ${FLAG} --environment local --evidence <run> --summary <text>`;
    const message = noOutcomeMessage(
      FLAG,
      "managed-example",
      { path: "infra/environments/managed-example/environment.yaml" },
      true,
      true,
    );
    expect(message).toContain(`run \`${clearance}\`.`);
  });
});
