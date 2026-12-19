import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";
import type { StepRun } from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const CHECK = "Check each image name's visibility before any registry write";
const LOGIN = "Log in to the registry";
const REGISTRY_WRITES = [
  "Push each image tar file by digest, with no tag",
  "Sign each image digest, keylessly",
  "Attest each image with its three predicates",
  "Apply the version tag after signing",
];
const CALLER = "corekraft/kore";
const SCAN_STEP =
  "Read the plaintext-scan value from the vps overlay at the platform commit the caller pinned";

interface Name {
  readonly name: string;
  readonly token: string;
  readonly tags: string;
  readonly anonymous: string;
  readonly visibility?: "public";
}

const pkg = (
  name: string,
  changes: Partial<Omit<Name, "name">> = {},
): Name => ({
  name,
  token: "token",
  tags: "200",
  anonymous: "401",
  ...changes,
});

const CURL_STUB = [
  'url="${@: -1}"',
  'case "$*" in',
  '  *"/v2/"*) kind=tags; ref="${url#*/v2/}"; ref="${ref%/tags/list}" ;;',
  '  *"-K -"*) kind=auth; ref="${url#*scope=repository:}"; ref="${ref%:pull}" ;;',
  '  *) kind=anon; ref="${url#*scope=repository:}"; ref="${ref%:pull}" ;;',
  "esac",
  'echo "$*" >> "$(dirname "$0")/../calls"',
  'case "$*" in *"-K -"*) cat >> "$(dirname "$0")/../config" ;; esac',
  'answer="$(grep "^$kind $ref " "$(dirname "$0")/../answers" | cut -d" " -f3)"',
  'if [[ "$kind" == auth ]]; then',
  '  [[ "$answer" == token ]] || exit 22',
  '  echo \'{"token":"t"}\'',
  'elif [[ "$answer" == error ]]; then',
  "  exit 6",
  "else",
  '  echo "$answer"',
  "fi",
].join("\n");

function answersOf(ref: string, names: readonly Name[]): string {
  return names
    .flatMap((entry) => {
      const full = `${ref}/${entry.name}`;
      return [
        `auth ${full} ${entry.token}`,
        `tags ${full} ${entry.tags}`,
        `anon ${full} ${entry.anonymous}`,
      ];
    })
    .join("\n");
}

function checkRun(
  body: string,
  visibility: string,
  names: readonly Name[],
  repo: string = CALLER,
  plaintextScan: string = "true",
): StepRun {
  return runStep(body, CHECK, {
    env: (root) => ({
      OUT: join(root, "out"),
      ACTOR: "kore-bot",
      GITHUB_TOKEN: "github-token",
      GITHUB_REPOSITORY: repo,
      REPO: repo,
      IMAGE_NAMESPACE: repo,
      PLAINTEXT_SCAN: plaintextScan,
    }),
    stubs: {
      gh: `echo "$*" >> "$(dirname "$0")/../gh-calls"\necho "GH_TOKEN=$GH_TOKEN" >> "$(dirname "$0")/../gh-calls"\n${visibility}`,
      curl: CURL_STUB,
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      writeFileSync(
        join(root, "out", "images.ndjson"),
        names
          .map(
            (entry) =>
              `${JSON.stringify({ name: entry.name, visibility: entry.visibility })}\n`,
          )
          .join(""),
      );
      writeFileSync(
        join(root, "answers"),
        answersOf(repo.toLowerCase(), names),
      );
    },
  });
}

function linesOf(result: StepRun, file: string): string[] {
  const path = join(result.root, file);
  return existsSync(path)
    ? readFileSync(path, "utf8").trimEnd().split("\n")
    : [];
}

function stepText(body: string, name: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`      - name: ${name}`);
  if (start < 0) {
    throw new Error(`the workflow has no step named "${name}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith("      - name:"),
  );
  return lines.slice(start, next < 0 ? lines.length : next).join("\n");
}

const PUBLIC = "echo false";
const PRIVATE = "echo true";

describe("the app-images workflow passes a public caller only when every package is private", () => {
  it("exits 0 when every package refuses an anonymous pull with 401 or 403", async () => {
    const result = checkRun(await text(), PUBLIC, [
      pkg("api"),
      pkg("web", { anonymous: "403" }),
    ]);
    expect(result.status).toBe(0);
    expect(linesOf(result, "calls")).toContain(
      "-sS -o /dev/null -w %{http_code} -K - https://ghcr.io/v2/corekraft/kore/api/tags/list",
    );
  });

  it("gives the caller's credentials to curl through stdin, never in its arguments", async () => {
    const result = checkRun(await text(), PUBLIC, [pkg("api")]);
    expect(result.status).toBe(0);
    expect(linesOf(result, "calls").join("\n")).not.toMatch(
      /github-token|Bearer/,
    );
    expect(linesOf(result, "config")).toEqual(
      expect.arrayContaining([
        'user = "kore-bot:github-token"',
        'header = "Authorization: Bearer t"',
      ]),
    );
  });

  it("stops and names the package whose anonymous token request answers 200", async () => {
    const result = checkRun(await text(), PUBLIC, [
      pkg("api", { anonymous: "200" }),
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("corekraft/kore/api");
    expect(result.stderr).toContain("200");
    expect(result.stderr).toContain(
      "A GitHub package cannot be made private again once public",
    );
    expect(result.stderr).toContain(
      "stays public until the package is deleted",
    );
  });

  it("stops and names the package whose authenticated tag list is 404", async () => {
    const result = checkRun(await text(), PUBLIC, [
      pkg("api", { tags: "404" }),
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("corekraft/kore/api");
    expect(result.stderr).toContain("Push a first image to corekraft/kore/api");
  });

  it("stops at the second name when the first passes and the second fails", async () => {
    const result = checkRun(await text(), PUBLIC, [
      pkg("api"),
      pkg("web", { tags: "404" }),
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("corekraft/kore/web");
    expect(result.stderr).not.toContain("corekraft/kore/api");
  });

  it.each([
    ["the authenticated token request answers 500", { token: "500" }],
    ["the tag list answers 500", { tags: "500" }],
    ["the anonymous token request answers 500", { anonymous: "500" }],
    ["the tag list request fails in transport", { tags: "error" }],
    ["the anonymous token request fails in transport", { anonymous: "error" }],
  ])("stops and names the package when %s", async (_, changes) => {
    const result = checkRun(await text(), PUBLIC, [pkg("api", changes)]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("corekraft/kore/api");
  });
});

describe("the app-images workflow reads the caller's repository and image names", () => {
  it("reads the repository named by GITHUB_REPOSITORY, with GITHUB_TOKEN as the gh token", async () => {
    const result = checkRun(await text(), PRIVATE, []);
    expect(linesOf(result, "gh-calls")).toEqual([
      "api repos/corekraft/kore --jq .private",
      "GH_TOKEN=github-token",
    ]);
  });

  it("lowercases the owner and repo in each image name", async () => {
    const result = checkRun(
      await text(),
      PUBLIC,
      [pkg("api")],
      "Corekraft/Kore",
    );
    expect(result.status).toBe(0);
    expect(linesOf(result, "calls").join("\n")).toContain(
      "https://ghcr.io/v2/corekraft/kore/api/tags/list",
    );
  });
});

describe("the app-images workflow leaves a private caller alone", () => {
  it("exits 0 with no registry request when the repository is private", async () => {
    const result = checkRun(await text(), PRIVATE, [
      pkg("api", { anonymous: "200", tags: "404" }),
    ]);
    expect(result.status).toBe(0);
    expect(linesOf(result, "calls")).toEqual([]);
  });
});

describe("the app-images workflow stops when it cannot read the caller's visibility", () => {
  it("stops, names the repository, and makes no registry request when the gh call fails", async () => {
    const result = checkRun(await text(), "exit 1", [pkg("api")]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("repos/corekraft/kore");
    expect(linesOf(result, "calls")).toEqual([]);
  });

  it("stops, and makes no registry request, when the answer is neither true nor false", async () => {
    const result = checkRun(await text(), "echo maybe", [pkg("api")]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("maybe");
    expect(linesOf(result, "calls")).toEqual([]);
  });
});

describe("the app-images workflow skips the visibility check for an image that declares public", () => {
  it("skips the registry check for a public image that would pull anonymously, and still checks each private image", async () => {
    const result = checkRun(await text(), PUBLIC, [
      { ...pkg("frontend", { anonymous: "200" }), visibility: "public" },
      pkg("api"),
    ]);
    expect(result.status).toBe(0);
    const calls = linesOf(result, "calls").join("\n");
    expect(calls).toContain("corekraft/kore/api/tags/list");
    expect(calls).not.toContain("corekraft/kore/frontend");
  });
});

describe("the app-images workflow lets a public image through and leaves its plaintext scan to kore eval", () => {
  it.each([
    ["the scan is false, in a public repository", PUBLIC, "false"],
    ["the scan is false, in a private repository", PRIVATE, "false"],
    ["the scan value is empty", PUBLIC, ""],
  ])(
    "names the image and the scan, stops nothing, and makes no registry request when %s",
    async (_case, visibility, scan) => {
      const result = checkRun(
        await text(),
        visibility,
        [{ ...pkg("frontend"), visibility: "public" }],
        CALLER,
        scan,
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toContain("frontend");
      expect(result.stdout).toContain("plaintext scan");
      expect(result.stdout).toContain("app-repository-plaintext-scan");
      expect(result.stdout).toContain(
        "infra/environments/vps/environment.yaml",
      );
      expect(result.stdout).toContain("kore eval");
      expect(linesOf(result, "calls")).toEqual([]);
      expect(linesOf(result, "gh-calls").join("\n")).not.toContain("packages");
    },
  );

  it("reads the scan before the visibility check, and passes its output into the check", async () => {
    const body = await text();
    expect(body.indexOf(SCAN_STEP)).toBeLessThan(body.indexOf(CHECK));
    expect(stepText(body, CHECK)).toContain(
      "PLAINTEXT_SCAN: ${{ steps.scan.outputs.plaintext_scan }}",
    );
  });
});

describe("the app-images workflow runs the visibility check before any registry write", () => {
  it("puts the check before the log-in step of the sign job and every registry write", async () => {
    const body = (await text()).split("\n  sign:\n")[1] ?? "";
    const check = body.indexOf(CHECK);
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(body.indexOf(LOGIN));
    for (const write of REGISTRY_WRITES) {
      expect(check).toBeLessThan(body.indexOf(write));
    }
  });

  it("never skips or ignores a failure of the check", async () => {
    const step = stepText(await text(), CHECK);
    expect(step).not.toMatch(/^ {8}if:/m);
    expect(step).not.toContain("continue-on-error");
  });
});
