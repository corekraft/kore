import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  asRegistry,
  contextOf,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { admitAndRecord } from "./spawn-hc-admit-record.js";
import { spawnHc } from "./spawn-hc.js";
import { startSession } from "./spawn-hc-start.js";
import { startLedgerWatch } from "./spawn-hc-watch.js";
import { productBriefFor } from "./spawn-product.js";
import { recordHostSample } from "./spawn-sample.js";
import { FAILED, fail } from "./output.js";
import type { ProductBrief } from "./brief.js";

vi.mock("./spawn-hc-admit-record.js");
vi.mock("./spawn-hc-start.js");
vi.mock("./spawn-hc-watch.js");
vi.mock("./spawn-product.js");
vi.mock("./spawn-sample.js");
vi.mock("./output.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./output.js")>()),
  fail: vi.fn(),
}));

let deps: FakeDeps;
let admitted: Admitted;

beforeEach(() => {
  vi.clearAllMocks();
  deps = fakeDeps();
  admitted = {
    requested: {
      values: {
        role: "reader",
        name: "image-trust-reader",
        brief: "Read the rules.",
        model: "claude-sonnet-5-5",
        effort: "high",
      },
      timeoutMs: 60_000,
      tier: { tierSource: "definition" },
    },
    parent: { parent: "t1", delivery: false },
    terminals: new FakeTerminals(),
    reserved: {
      registry: asRegistry(fakeRegistry()),
      cwd: "/repo",
      main: "/main",
    },
  };
  vi.mocked(admitAndRecord).mockResolvedValue(admitted);
  vi.mocked(startSession).mockResolvedValue({ terminal: "t2" });
  vi.mocked(fail).mockImplementation((_deps, _json, code) => code);
});

const shareOf = vi.fn();

describe("spawnHc refuses what admission refuses, and starts nothing", () => {
  it("returns the admission's refusal through fail, and starts no session or watch", async () => {
    vi.mocked(admitAndRecord).mockResolvedValue({
      error: "no parent",
      code: FAILED,
    });

    await expect(spawnHc(contextOf(deps), shareOf)).resolves.toBe(FAILED);

    expect(fail).toHaveBeenCalledExactlyOnceWith(
      deps,
      false,
      FAILED,
      "no parent",
    );
    expect(startSession).not.toHaveBeenCalled();
    expect(startLedgerWatch).not.toHaveBeenCalled();
  });

  it("refuses a session hc does not start through fail, and starts no ledger watch", async () => {
    vi.mocked(startSession).mockResolvedValue({
      error: "hc did not start image-trust-reader: no.",
    });

    await expect(spawnHc(contextOf(deps), shareOf)).resolves.toBe(FAILED);

    expect(fail).toHaveBeenCalledExactlyOnceWith(
      deps,
      false,
      FAILED,
      "hc did not start image-trust-reader: no.",
    );
    expect(startLedgerWatch).not.toHaveBeenCalled();
    expect(recordHostSample).not.toHaveBeenCalled();
  });
});

describe("spawnHc admits the launch with the share it was given, so the ticket is recorded with it", () => {
  it("passes its context and share to admitAndRecord, which admits the launch and records its ticket", async () => {
    await spawnHc(contextOf(deps), shareOf);

    expect(admitAndRecord).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      shareOf,
    );
  });
});

describe("spawnHc hands the on-demand product brief to startSession", () => {
  const PRODUCT: ProductBrief = {
    kind: "documents",
    product: "backup",
    files: ["docs/domains/backup/CHARTER.md"],
  };

  it("looks up the product with the role, the idea and the main checkout, after admission", async () => {
    admitted.requested.idea = "#338";

    await spawnHc(contextOf(deps), shareOf);

    expect(productBriefFor).toHaveBeenCalledExactlyOnceWith(
      deps,
      "/main",
      "reader",
      "#338",
    );
  });

  it("passes the product the lookup returns to startSession as its third argument", async () => {
    vi.mocked(productBriefFor).mockResolvedValue(PRODUCT);

    await spawnHc(contextOf(deps), shareOf);

    expect(startSession).toHaveBeenCalledExactlyOnceWith(
      deps,
      admitted,
      PRODUCT,
    );
  });

  it("passes no product to startSession when the lookup returns none", async () => {
    vi.mocked(productBriefFor).mockResolvedValue(undefined);

    await spawnHc(contextOf(deps), shareOf);

    expect(startSession).toHaveBeenCalledExactlyOnceWith(
      deps,
      admitted,
      undefined,
    );
    expect(vi.mocked(startSession).mock.calls[0]?.[2]).toBeUndefined();
  });

  it("looks up no product for a spawn admission refuses", async () => {
    vi.mocked(admitAndRecord).mockResolvedValue({
      error: "no parent",
      code: FAILED,
    });

    await spawnHc(contextOf(deps), shareOf);

    expect(productBriefFor).not.toHaveBeenCalled();
  });
});

describe("spawnHc takes one host sample for the session it started", () => {
  it("samples the host for the started terminal, after the session starts and before the ledger watch", async () => {
    await spawnHc(contextOf(deps), shareOf);

    expect(recordHostSample).toHaveBeenCalledExactlyOnceWith(
      deps,
      admitted.terminals,
      { name: "image-trust-reader", terminal: "t2" },
    );
    expect(
      vi.mocked(recordHostSample).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(startLedgerWatch).mock.invocationCallOrder[0] ?? 0,
    );
  });
});

describe("spawnHc starts the ledger watch after the session, under its parent", () => {
  it("starts the watch with the bundle, the main checkout and the parent, then prints and exits 0", async () => {
    await expect(spawnHc(contextOf(deps), shareOf)).resolves.toBe(0);

    expect(startLedgerWatch).toHaveBeenCalledExactlyOnceWith(
      deps,
      admitted.terminals,
      {
        bundle: "/main/skills/bin/harness.mjs",
        main: "/main",
        parent: "t1",
      },
    );
    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      "Spawned image-trust-reader (claude-sonnet-5-5) on hc terminal t2; collect its result with `session wait image-trust-reader`.\n",
    );
  });

  it("prints a JSON object for a --json caller", async () => {
    await spawnHc(contextOf(deps, { json: true }), shareOf);

    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      '{"name":"image-trust-reader","terminal":"t2","model":"claude-sonnet-5-5","role":"reader","effort":"high"}\n',
    );
  });
});

describe("spawnHc prints the verified model for a checked role", () => {
  beforeEach(() => {
    admitted.requested.values.role = "challenger";
    admitted.requested.values.model = "claude-sonnet-5-5";
    vi.mocked(startSession).mockResolvedValue({
      terminal: "t2",
      verified: "claude-sonnet-5-5",
    });
  });

  it("prints model verified on its own line after the spawned line", async () => {
    await expect(spawnHc(contextOf(deps), shareOf)).resolves.toBe(0);

    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      "Spawned image-trust-reader (claude-sonnet-5-5) on hc terminal t2; collect its result with `session wait image-trust-reader`.\nmodel verified: claude-sonnet-5-5\n",
    );
  });

  it("adds the verified model as modelVerified in the JSON object", async () => {
    await spawnHc(contextOf(deps, { json: true }), shareOf);

    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      '{"name":"image-trust-reader","terminal":"t2","model":"claude-sonnet-5-5","role":"challenger","effort":"high","modelVerified":"claude-sonnet-5-5"}\n',
    );
  });
});
