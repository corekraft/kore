import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { publishOf } from "./publish.js";
import { buildSnapshot, type CockpitSnapshot } from "./snapshot-builder.js";

vi.mock("./snapshot-builder.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./snapshot-builder.js")>()),
  buildSnapshot: vi.fn(),
}));

const NOW = "2026-12-16T09:00:00Z";
const NONPROD_INGEST =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshots";
const OLD_INGEST = "https://ingest.example.test/cockpit/snapshot";
const ENV = {
  COCKPIT_TARGET: "nonprod",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example.test/oidc?run=7",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "runner-request-secret",
};
const OIDC_TOKEN = "oidc-token-secret";
const ONE_STEP_PLAN = {
  service: "demo",
  purpose: "Show the demo cockpit.",
  source: { file: "demo.md", version: "1" },
  steps: [
    {
      alias: "0",
      title: "Add the probe",
      state: "done" as const,
      blockedCause: null,
      replaces: null,
      subjectKey: "demo-probe",
      lastChange: null,
      link: null,
      proofLink: null,
    },
  ],
};

function snapshotWithServiceNames(names: string[]): CockpitSnapshot {
  return {
    schemaVersion: 1,
    observedAt: NOW,
    generatedAt: NOW,
    services: names.map((name) => ({
      name,
      ideas: [],
      features: [],
      uptime: {},
    })),
    plans: [ONE_STEP_PLAN],
    changes: [],
  };
}

function demoFileSystem(): FileSystem {
  const fake = {
    readdir: async () => ["demo.yaml"],
    readFile: async (path: string) =>
      path.endsWith("service-plans.txt")
        ? "demo demo.md\n"
        : "## Purpose\n\nShow the demo cockpit.\n\n### Step 0: Add the probe\n",
  };
  return fake as unknown as FileSystem;
}

function fetchThatAccepts() {
  return vi.fn(async (input: string | URL, _init?: RequestInit) => {
    if (String(input).includes("token.example.test")) {
      return new Response(JSON.stringify({ value: OIDC_TOKEN }), {
        status: 200,
      });
    }
    return new Response("", { status: 202 });
  });
}

beforeEach(() => {
  vi.mocked(buildSnapshot).mockReset();
});

describe("publishOf prints the body size on stderr and posts the same body", () => {
  it("adds one size line to stderr and leaves stdout as the posted line", async () => {
    vi.mocked(buildSnapshot).mockReturnValue(
      snapshotWithServiceNames(["demo"]),
    );
    const fetch = fetchThatAccepts();

    const outcome = await publishOf(demoFileSystem(), "/repo", NOW, ENV, fetch);

    const ingest = fetch.mock.calls.find(
      ([input]) => String(input) === NONPROD_INGEST,
    );
    const body = ingest?.[1]?.body as string;
    expect(outcome).toEqual({
      ok: true,
      stdout:
        "Posted the snapshot of 1 service to Undercurrent (status 202).\n",
      stderr: [
        `The post body is ${new TextEncoder().encode(body).length} bytes.\n`,
      ],
    });
  });
});

describe("publishOf warns on stderr when the body is above 48 KiB", () => {
  it("adds a warning line after the size line and still posts the body", async () => {
    const names = Array.from(
      { length: 60 },
      (_, index) => `service-${index}-${"n".repeat(1000)}`,
    );
    vi.mocked(buildSnapshot).mockReturnValue(snapshotWithServiceNames(names));
    const fetch = fetchThatAccepts();

    const outcome = await publishOf(demoFileSystem(), "/repo", NOW, ENV, fetch);

    const ingest = fetch.mock.calls.find(
      ([input]) => String(input) === NONPROD_INGEST,
    );
    const body = ingest?.[1]?.body as string;
    const bytes = new TextEncoder().encode(body).length;
    expect({ bytes, outcome }).toEqual({
      bytes,
      outcome: {
        ok: true,
        stdout:
          "Posted the snapshot of 60 services to Undercurrent (status 202).\n",
        stderr: [
          `The post body is ${bytes} bytes.\n`,
          `The post body is over the 48 KiB warning limit of 49152 bytes. Split the post per service before the ingest route refuses a body over 64 KiB.\n`,
        ],
      },
    });
    expect(bytes).toBeGreaterThan(49152);
  });
});

describe("publishOf posts to COCKPIT_INGEST_URL when only that variable is set", () => {
  it("posts the snapshot to the address of COCKPIT_INGEST_URL and reports the status", async () => {
    vi.mocked(buildSnapshot).mockReturnValue(
      snapshotWithServiceNames(["demo"]),
    );
    const fetch = fetchThatAccepts();

    const outcome = await publishOf(
      demoFileSystem(),
      "/repo",
      NOW,
      {
        COCKPIT_INGEST_URL: OLD_INGEST,
        ACTIONS_ID_TOKEN_REQUEST_URL: ENV.ACTIONS_ID_TOKEN_REQUEST_URL,
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: ENV.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
      },
      fetch,
    );

    expect(outcome).toMatchObject({
      ok: true,
      stdout:
        "Posted the snapshot of 1 service to Undercurrent (status 202).\n",
    });
    expect(fetch.mock.calls.map(([input]) => String(input))).toContain(
      OLD_INGEST,
    );
  });
});
