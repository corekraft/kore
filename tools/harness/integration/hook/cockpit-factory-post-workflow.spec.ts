import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const WORKFLOW = readFileSync(
  join(repo, ".github/workflows/cockpit-factory-post.yml"),
  "utf8",
);
const SNAPSHOT = "https://undercurrent.example/api/cockpit/snapshot";
const FLAG_OFF =
  "Turn the flag undercurrent.cockpit-factory off in infra/environments/nonprod/flags/undercurrent.json.";

const SIGN_IN =
  "That hides only the factory block, so also restore sign-in: check golden-path-signin in infra/environments/nonprod/environment.yaml and the sign-in settings of the running BFF.";

const curl = `printf '%s\\n' "$@" > "$(dirname "$0")/../curl-args"
printf '%s' "$STUB_STATUS"
exit "$STUB_EXIT"`;

function read(status: string, curlExit = 0): StepRun {
  return runStep(WORKFLOW, "Read the snapshot with no session", {
    env: (root) => ({
      COCKPIT_SNAPSHOT_URL: SNAPSHOT,
      STUB_STATUS: status,
      STUB_EXIT: String(curlExit),
      BASH_ENV: join(root, "errexit"),
    }),
    stubs: { curl },
    setup: (root) => {
      writeFileSync(join(root, "errexit"), "set -e\n");
    },
  });
}

describe("the factory post reads the snapshot with no session", () => {
  it("sends one plain GET with no header, cookie or token, follows no redirect and drops the body", () => {
    const sent = readFileSync(join(read("302").root, "curl-args"), "utf8");

    expect(sent.trimEnd().split("\n")).toEqual([
      "-sS",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "--max-time",
      "30",
      SNAPSHOT,
    ]);
  });

  it.each(["302", "401"])("passes when the read is refused with %s", (code) => {
    const result = read(code);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      `The snapshot read with no session answered with status ${code}.\n`,
    );
  });

  it.each([0, 18])(
    "fails a 200, says to turn the flag off and to restore sign-in, when curl exits %i",
    (curlExit) => {
      const result = read("200", curlExit);

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(`${FLAG_OFF} ${SIGN_IN}`);
    },
  );

  it.each(["204", "307", "403", "404", "500", "503"])(
    "fails %s as unknown and asks for a new post, not a rerun",
    (code) => {
      const result = read(code);

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(`answered with status ${code}.`);
      expect(result.stdout).toContain("The result is unknown:");
      expect(result.stdout).toContain("harness cockpit factory-publish");
      expect(result.stdout).not.toMatch(/rerun|Turn the flag/i);
    },
  );

  it.each([
    ["000", 7],
    ["", 127],
  ])(
    "fails as unknown when no status came back, printed %j with curl exit %i",
    (printed, curlExit) => {
      const result = read(printed, curlExit);

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(
        `The result is unknown: no status came back from ${SNAPSHOT}.`,
      );
      expect(result.stdout).toContain("harness cockpit factory-publish");
      expect(result.stdout).not.toMatch(/rerun|answered with status/i);
    },
  );
});

const NONPROD = "https://undercurrent.nonprod.example/api/tiles";
const PROD = "https://undercurrent.prod.example/api/tiles";
const PAGE = '{"seq":7,"tiles":[]}';
const HOST_RECORD = {
  schemaVersion: 1,
  observedAt: "2026-01-02T03:04:05.000Z",
  release: "v0.0.1 released 2026-01-01",
  envs: { nonprod: "unknown", prod: "unknown" },
  owner: [{ text: "Pick a colour — blue or green", url: null }],
};

interface Answer {
  readonly status: string;
  readonly exit?: number;
  readonly body?: string;
}

const answeringCurl = `printf '%s\\n' "$@" >> "$(dirname "$0")/../curl-args"
here="$(dirname "$0")/.."
name=NONPROD
if [ "\${!#}" = "$COCKPIT_PROD_TILES_URL" ]; then name=PROD; fi
while [ "$1" != "-o" ]; do shift; done
if [ -f "$here/$name.body" ]; then cp "$here/$name.body" "$2"; fi
status="STUB_STATUS_$name"
exit_code="STUB_EXIT_$name"
printf '%s' "\${!status}"
exit "\${!exit_code}"`;

function readEnvs(
  nonprod: Answer,
  prod: Answer,
  record: object = HOST_RECORD,
): StepRun & { readonly record: unknown } {
  const answers = { NONPROD: nonprod, PROD: prod };
  const result = runStep(WORKFLOW, "Read the two environments", {
    env: (root) => ({
      COCKPIT_NONPROD_TILES_URL: NONPROD,
      COCKPIT_PROD_TILES_URL: PROD,
      STUB_STATUS_NONPROD: nonprod.status,
      STUB_EXIT_NONPROD: String(nonprod.exit ?? 0),
      STUB_STATUS_PROD: prod.status,
      STUB_EXIT_PROD: String(prod.exit ?? 0),
      BASH_ENV: join(root, "errexit"),
    }),
    stubs: { curl: answeringCurl },
    setup: (root) => {
      writeFileSync(join(root, "errexit"), "set -e\n");
      writeFileSync(join(root, "record.json"), JSON.stringify(record));
      for (const [name, { body }] of Object.entries(answers)) {
        if (body !== undefined) {
          writeFileSync(join(root, `${name}.body`), body);
        }
      }
    },
  });
  const posted = readFileSync(join(result.root, "record.json"), "utf8");
  return { ...result, record: JSON.parse(posted) };
}

const UP: Answer = { status: "200", body: PAGE };

describe("the factory post reads the two environments from their public names", () => {
  it("writes up for both into the record and keeps every other field", () => {
    const result = readEnvs(UP, UP);

    expect(result.status).toBe(0);
    expect(result.record).toEqual({
      ...HOST_RECORD,
      envs: { nonprod: "up", prod: "up" },
    });
    expect(result.stdout).toBe(
      "The public names read as nonprod up and prod up.\n",
    );
  });

  it.each([
    ["down", "a 503", { status: "503" }],
    ["down", "a 500 with a cut body", { status: "500", exit: 18 }],
    ["unknown", "a 404", { status: "404", body: PAGE }],
    ["unknown", "a redirect", { status: "302" }],
    ["unknown", "a page that is not JSON", { status: "200", body: "<html>" }],
    ["unknown", "a seq that is text", { status: "200", body: '{"seq":"7"}' }],
    ["unknown", "a JSON list", { status: "200", body: "[1]" }],
    ["unknown", "an empty page", { status: "200", body: "" }],
    ["unknown", "no connection", { status: "000", exit: 7 }],
    ["unknown", "no answer in time", { status: "000", exit: 28 }],
    ["unknown", "an unknown host name", { status: "000", exit: 6 }],
    ["unknown", "a curl that did not run", { status: "", exit: 127 }],
  ])("says %s on %s and still lets the post run", (state, _case, answer) => {
    const result = readEnvs(answer, answer);

    expect(result.status).toBe(0);
    expect(result.record).toMatchObject({
      envs: { nonprod: state, prod: state },
    });
  });

  it("reads each name on its own", () => {
    const result = readEnvs({ status: "503" }, UP);

    expect(result.record).toMatchObject({
      envs: { nonprod: "down", prod: "up" },
    });
  });

  it("does not take the page of nonprod as the answer of prod", () => {
    const result = readEnvs(UP, { status: "200" });

    expect(result.record).toMatchObject({
      envs: { nonprod: "up", prod: "unknown" },
    });
  });
});

describe("the read of the two environments is the one the post sends", () => {
  it("replaces the state that the agent host read", () => {
    const none = { status: "000", exit: 7 };

    const result = readEnvs(none, none, {
      ...HOST_RECORD,
      envs: { nonprod: "up", prod: "down" },
    });

    expect(result.record).toMatchObject({
      envs: { nonprod: "unknown", prod: "unknown" },
    });
  });

  it("sends one plain GET to each name, with no header, cookie or token, and follows no redirect", () => {
    const result = readEnvs(UP, UP);
    const sent = readFileSync(join(result.root, "curl-args"), "utf8");
    const get = (url: string) => [
      "-sS",
      "-o",
      join(result.root, "tiles"),
      "-w",
      "%{http_code}",
      "--max-time",
      "30",
      url,
    ];

    expect(sent.trimEnd().split("\n")).toEqual([...get(NONPROD), ...get(PROD)]);
  });

  it("says unknown, never down, with the real curl on a port that refuses the connection", () => {
    const closed = "http://127.0.0.1:1/api/tiles";
    const result = runStep(WORKFLOW, "Read the two environments", {
      env: (root) => ({
        COCKPIT_NONPROD_TILES_URL: closed,
        COCKPIT_PROD_TILES_URL: closed,
        BASH_ENV: join(root, "errexit"),
      }),
      setup: (root) => {
        writeFileSync(join(root, "errexit"), "set -e\n");
        writeFileSync(join(root, "record.json"), JSON.stringify(HOST_RECORD));
      },
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "The public names read as nonprod unknown and prod unknown.\n",
    );
  });
});
