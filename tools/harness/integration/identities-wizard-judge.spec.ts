import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  EVERY_ITEM,
  HOST,
  JUDGE_NAMES,
  VPS,
  YES,
  read,
  removeScratch,
  runWizard,
  sandbox,
  sentKeys,
  sshCalls,
  stock,
} from "./identities-wizard-support.js";

afterEach(removeScratch);

describe("identities wizard --judge sends the judge identity through kore-vps", () => {
  it("sends only the four judge items, encrypted to the judge VM's key, through kore-vps", () => {
    const box = sandbox();
    stock(box, EVERY_ITEM);

    const result = runWizard(box, ["--judge", VPS], YES);

    expect(result.status).toBe(0);
    const ssh = sshCalls(box);
    expect(ssh).toHaveLength(2);
    expect(ssh[0]).toContain(`-- ${VPS} incus exec kore-judge`);
    expect(ssh[0]).toContain("age-keygen -y");
    expect(ssh[1]).toContain(`-- ${VPS} incus exec kore-judge`);
    expect(ssh[1]).toContain(
      "sops --config /dev/null encrypt --age age1hostpublickeyfortests",
    );
    expect(ssh[1]).toContain(".config/kore/identities.sops.json");
    expect(sentKeys(box)).toEqual([...JUDGE_NAMES].sort());
  });

  it("never names the kore-agents host, so no agent identity reaches it", () => {
    const box = sandbox();
    stock(box, EVERY_ITEM);

    runWizard(box, ["--judge", VPS], YES);

    expect(read(box.calls)).not.toContain(HOST);
  });

  it("puts no secret in argv, in the output or on either disk", () => {
    const box = sandbox();
    stock(box, EVERY_ITEM);

    const result = runWizard(box, ["--judge", VPS], YES);

    const shown = `${result.stdout}${result.stderr}${read(box.calls)}`;
    for (const value of Object.values(EVERY_ITEM)) {
      expect(shown).not.toContain(value);
    }
    expect(readdirSync(box.cwd)).toEqual([]);
    expect(readdirSync(box.home)).toEqual([]);
  });

  it("stops and names the judge VM when it has no age key, and sends nothing", () => {
    const box = sandbox();
    stock(box, EVERY_ITEM);
    writeFileSync(`${box.bin}/ssh`, "#!/bin/sh\nexit 255\n");

    const result = runWizard(box, ["--judge", VPS], YES);

    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("kore-judge");
    expect(read(box.sshStdin)).toBe("");
  });

  it("sends nothing when you decline at the confirmation", () => {
    const box = sandbox();
    stock(box, EVERY_ITEM);

    const result = runWizard(box, ["--judge", VPS], "\nn\n");

    expect(result.status).not.toBe(0);
    expect(read(box.sshStdin)).toBe("");
  });
});

describe("identities wizard --judge dry run and refusals", () => {
  it("dry run names the judge items, the kore-vps host and the judge VM, and changes nothing", () => {
    const box = sandbox();

    const result = runWizard(box, ["--judge", VPS, "--dry-run"], "");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(VPS);
    expect(result.stdout).toContain("kore-judge");
    for (const item of JUDGE_NAMES) {
      expect(result.stdout).toContain(item);
    }
    expect(existsSync(box.calls)).toBe(false);
    expect(readdirSync(box.cwd)).toEqual([]);
    expect(readdirSync(box.home)).toEqual([]);
  });

  it("refuses --judge together with --transfer, and runs nothing", () => {
    const box = sandbox();

    const result = runWizard(box, ["--transfer", HOST, "--judge", VPS], "");

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--judge sends only to the judge host");
    expect(existsSync(box.calls)).toBe(false);
  });

  it("refuses --judge without a host, and runs nothing", () => {
    const box = sandbox();

    const result = runWizard(box, ["--judge"], "");

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--judge needs a host");
    expect(existsSync(box.calls)).toBe(false);
  });
});
