import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FlagError,
  parseManifest,
  readManifestText,
  readOverlay,
  withFlagOn,
  type Overlay,
} from "../flag/index.js";
import { mergeRunActivate } from "./flag-activate-merge-run.js";
import { recordedLabels } from "./flag-activation-records.js";
import { assertCanTurnOn } from "./flag-command-helpers.js";
import { openLedger } from "./ledger-commands.js";
import { fakeContext, fakeLedger, NOW } from "./command-support.js";

vi.mock("./ledger-commands.js");
vi.mock("./flag-activation-records.js", () => ({ recordedLabels: vi.fn() }));
vi.mock("./flag-command-helpers.js", () => ({ assertCanTurnOn: vi.fn() }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  parseManifest: vi.fn(),
  readManifestText: vi.fn(),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const OTHER = "platform-shared-gateway";
const VPS_PATH = "infra/environments/vps/environment.yaml";

function overlay(
  environment: string,
  features: Record<string, boolean>,
  production = true,
): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features,
    production,
  };
}

function givenOverlays(target: Overlay, merge = true) {
  const local = overlay(
    "local",
    { "flag-activate-accepts-merge-run": merge },
    false,
  );
  vi.mocked(readOverlay).mockImplementation((_fs, _root, environment) =>
    Promise.resolve(environment === "local" ? local : target),
  );
}

const askFor = (target: Overlay, source = "merge-run") => ({
  flag: FLAG,
  environment: target.environment,
  overlay: target,
  source,
});

beforeEach(() => {
  vi.mocked(readManifestText).mockResolvedValue('{"flags":[]}');
  vi.mocked(parseManifest).mockReturnValue([
    { name: FLAG, applies: ["vps", "local"] },
  ] as never);
  vi.mocked(assertCanTurnOn).mockResolvedValue(undefined);
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(recordedLabels).mockResolvedValue(new Set());
  givenOverlays(overlay("vps", { [FLAG]: false }));
});

describe("mergeRunActivate refuses a request it may not serve", () => {
  it("refuses while the merge-run flag is off in local, leaving the overlay unchanged", async () => {
    const vps = overlay("vps", { [FLAG]: false });
    givenOverlays(vps, false);
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow(
      new FlagError(
        `--source merge-run is not available: flag-activate-accepts-merge-run is off in infra/environments/local/environment.yaml, so ${VPS_PATH} is unchanged. Run \`harness flag activate ${FLAG} --environment vps\` without --source.`,
      ),
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a source other than merge-run and names the value it was given", async () => {
    const vps = overlay("vps", { [FLAG]: false });
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps, "clearance")),
    ).rejects.toThrow(
      new FlagError(
        "--source takes only merge-run; it is `clearance`. Pass --source merge-run, or omit --source, then rerun.",
      ),
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses merge-run in an environment other than vps, leaving its overlay unchanged", async () => {
    const other = overlay("managed-example", { [FLAG]: false });
    givenOverlays(other);
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(other)),
    ).rejects.toThrow(
      new FlagError(
        "--source merge-run is for the vps environment only, and only when its overlay is marked production; managed-example is not, so infra/environments/managed-example/environment.yaml is unchanged. Rerun without --source to use a live run.",
      ),
    );
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("mergeRunActivate refuses a flag it cannot merge into vps", () => {
  it("refuses a flag that the flag check cannot turn on, and writes nothing", async () => {
    const vps = overlay("vps", {});
    const refusal = new FlagError(
      `${VPS_PATH} does not declare flag "${FLAG}".`,
    );
    vi.mocked(assertCanTurnOn).mockRejectedValue(refusal);
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow(refusal);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a flag whose catalog entry does not apply to vps", async () => {
    vi.mocked(parseManifest).mockReturnValue([
      { name: FLAG, applies: ["local"] },
    ] as never);
    const vps = overlay("vps", { [FLAG]: false });
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow(
      new FlagError(
        `${FLAG} does not apply to vps (infra/catalog/flags.yaml lists local), so ${VPS_PATH} is unchanged. Pass a flag that applies to vps, or check the flag name, then rerun.`,
      ),
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a flag that is already on in vps, naming the outcome command to record first", async () => {
    const vps = overlay("vps", { [FLAG]: true });
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow(
      new FlagError(
        `${FLAG} is already on in vps, so there is no merge to run; ${VPS_PATH} is unchanged. Record its outcome with \`harness outcome record\`, then run \`harness flag activate ${FLAG} --environment vps\` without --source.`,
      ),
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a second flag that is on in vps with no recorded activation, naming the outcome command", async () => {
    const vps = overlay("vps", { [FLAG]: false, [OTHER]: true });
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow(
      new FlagError(
        `One new flag per merge: ${OTHER} is on in vps with no recorded activation, so ${VPS_PATH} is unchanged. Record their outcomes with \`harness outcome record\` and activate them with \`harness flag activate <flag> --environment vps\` without --source, or turn them off, then rerun.`,
      ),
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a second merge while the first merge's activation is still pending", async () => {
    const vps = overlay("vps", { [FLAG]: false, [OTHER]: true });
    vi.mocked(recordedLabels).mockResolvedValue(new Set());
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow(`One new flag per merge: ${OTHER} is on in vps`);
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("mergeRunActivate turns a flag on by writing its overlay", () => {
  it("writes the overlay with the flag on, appends a pending activation, and names it as pending", async () => {
    const vps = overlay("vps", { [FLAG]: false, [OTHER]: true });
    givenOverlays(vps);
    vi.mocked(recordedLabels).mockResolvedValue(new Set([`${OTHER}@vps`]));
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, out, writeFile } = fakeContext();
    expect(await mergeRunActivate(context, "/repo", askFor(vps))).toBe(0);
    expect(writeFile.mock.calls).toEqual([[`/repo/${VPS_PATH}`, "TURNED ON"]]);
    expect(ledger.write.mock.calls).toEqual([
      [
        {
          source: "claude",
          kind: "flag.activation-pending",
          occurredAt: NOW,
          label: `${FLAG}@vps`,
        },
      ],
    ]);
    expect(out()).toBe(
      `Flag ${FLAG} is on in vps; the merge is its run, and its activation is pending until a verification outcome is recorded and \`harness flag activate ${FLAG} --environment vps\` runs without --source.\n`,
    );
  });
});

describe("mergeRunActivate records a pending activation after the overlay write", () => {
  it("writes the overlay before it appends the pending activation", async () => {
    const vps = overlay("vps", { [FLAG]: false });
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, writeFile } = fakeContext();
    await mergeRunActivate(context, "/repo", askFor(vps));
    expect(writeFile.mock.invocationCallOrder[0]).toBeLessThan(
      ledger.write.mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("writes nothing and records nothing when the overlay write fails", async () => {
    const vps = overlay("vps", { [FLAG]: false });
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, writeFile } = fakeContext();
    writeFile.mockRejectedValueOnce(new Error("read-only file system"));
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow("read-only file system");
    expect(ledger.write).not.toHaveBeenCalled();
  });

  it("restores the overlay to its previous text and fails when the ledger rejects the pending activation", async () => {
    const vps = { ...overlay("vps", { [FLAG]: false }), text: "ORIGINAL" };
    const ledger = fakeLedger([], {
      ok: false,
      field: "label",
      message: "bad label.",
    });
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow(
      new FlagError(
        `${FLAG} is on in vps, but its pending activation was not recorded: bad label. The overlay is restored, so ${VPS_PATH} is unchanged. Fix the ledger, then rerun \`harness flag activate ${FLAG} --environment vps --source merge-run\`.`,
      ),
    );
    expect(writeFile.mock.calls).toEqual([
      [`/repo/${VPS_PATH}`, "TURNED ON"],
      [`/repo/${VPS_PATH}`, "ORIGINAL"],
    ]);
  });

  it("restores the overlay and rethrows when the ledger append throws", async () => {
    const vps = { ...overlay("vps", { [FLAG]: false }), text: "ORIGINAL" };
    const ledger = fakeLedger();
    ledger.write.mockRejectedValueOnce(new Error("disk full"));
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, writeFile } = fakeContext();
    await expect(
      mergeRunActivate(context, "/repo", askFor(vps)),
    ).rejects.toThrow("disk full");
    expect(writeFile).toHaveBeenLastCalledWith(`/repo/${VPS_PATH}`, "ORIGINAL");
  });

  it("prints a JSON object with the flag, environment and source when the command asks for JSON", async () => {
    const vps = overlay("vps", { [FLAG]: false });
    const { context, out } = fakeContext({ json: true });
    expect(await mergeRunActivate(context, "/repo", askFor(vps))).toBe(0);
    expect(out()).toBe(
      `${JSON.stringify({ flag: FLAG, environment: "vps", source: "merge-run" })}\n`,
    );
  });
});
