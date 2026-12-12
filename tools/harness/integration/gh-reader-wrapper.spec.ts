import { afterEach, describe, expect, it } from "vitest";
import {
  READER_TOKEN,
  box,
  gh,
  heldKeys,
  mints,
  removeBox,
  type Box,
} from "./gh-reader-wrapper-support.js";

const boxes: Box[] = [];
const fresh = (mode: "on" | "off" = "on"): Box => {
  const made = box(mode);
  boxes.push(made);
  return made;
};

afterEach(() => {
  for (const made of boxes.splice(0)) {
    removeBox(made);
  }
});

const ROUTED = `token=${READER_TOKEN}`;
const OWNER = "token=none";
const read = ["pr", "view", "1", "-R", "corekraft/kore"];

describe("the gh wrapper while the reader is off", () => {
  it("sends a known read to the current login", () => {
    const where = fresh("off");

    expect(gh(where, read).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });
});

describe("the gh wrapper while the reader is on", () => {
  it.each([
    ["pr", "view", "1", "-R", "corekraft/kore"],
    ["pr", "diff", "1", "--repo=corekraft/undercurrent"],
    ["issue", "list", "-R", "corekraft/kore"],
    ["run", "view", "9", "-R", "corekraft/kore"],
    ["api", "repos/corekraft/kore/pulls/1", "--jq", ".state"],
    ["api", "rate_limit"],
  ])("sends the known read gh %s to the reader token", (...args) => {
    expect(gh(fresh(), args).stdout).toContain(ROUTED);
  });

  it.each([
    ["pr", "merge", "1", "--squash", "-R", "corekraft/kore"],
    ["pr", "create", "--title", "x", "-R", "corekraft/kore"],
    ["pr", "view", "1", "--web", "-R", "corekraft/kore"],
    ["auth", "token"],
    ["api", "-X", "POST", "repos/corekraft/kore/issues", "--input", "-"],
    ["api", "user"],
  ])("keeps gh %s on the current login", (...args) => {
    const where = fresh();

    expect(gh(where, args).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });
});

const SIGNED_TOKEN =
  "ghs_1234567_eyJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJhIn0.Z3gd-xRN_2K";

describe("the gh wrapper and the token it mints", () => {
  it("routes a known read with a signed token that holds dots and hyphens", () => {
    const made = gh(fresh(), read, { FAKE_TOKEN: SIGNED_TOKEN });

    expect(made.stdout).toContain(`token=${SIGNED_TOKEN}`);
    expect(made.stderr).toBe("");
  });

  it.each([
    ["a mint that fails", `refused ${SIGNED_TOKEN} by GitHub`, "1"],
    ["a mint that prints more than a token", `token: ${SIGNED_TOKEN}`, "0"],
  ])("never prints a token after %s", (_case, output, exit) => {
    const where = fresh();
    const extra = { FAKE_TOKEN: output, FAKE_MINT_EXIT: exit };

    const first = gh(where, read, extra);
    const second = gh(where, read, extra);

    for (const made of [first, second]) {
      expect(made.stdout).toContain(OWNER);
      expect(made.stderr).toContain("uses the current login");
      expect(made.stderr).not.toContain("ghs_");
      expect(made.stderr).not.toContain("eyJ");
    }
  });
});

describe("the gh wrapper and reads that stay the caller's own", () => {
  it.each([
    ["pr", "status", "-R", "corekraft/kore"],
    ["issue", "status", "-R", "corekraft/kore"],
    ["pr", "list", "--author", "@me", "-R", "corekraft/kore"],
    ["issue", "list", "--assignee=@me", "-R", "corekraft/kore"],
    [
      "pr",
      "view",
      "https://github.com/other/repo/pull/1",
      "-R",
      "corekraft/kore",
    ],
    ["pr", "view", "1", "-R", "other/repo"],
    ["api", "repos/other/repo/pulls/1"],
    [
      "api",
      "graphql",
      "-f",
      "query=mutation { x }",
      "-f",
      "owner=corekraft",
      "-f",
      "name=kore",
    ],
    [
      "api",
      "graphql",
      "-f",
      "query=query { viewer { login } }",
      "-f",
      "owner=corekraft",
      "-f",
      "name=kore",
    ],
  ])("keeps gh %s %s %s on the current login", (...args) => {
    const where = fresh();

    expect(gh(where, args).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });

  it("leaves a call with a preset token alone", () => {
    const where = fresh();

    expect(gh(where, read, { GH_TOKEN: "preset" }).stdout).toContain(
      "token=preset",
    );
    expect(mints(where)).toBe(0);
  });

  it("routes a read whose mint also writes a warning on stderr", () => {
    const made = gh(fresh(), read, { FAKE_MINT_STDERR: "\nwarning: slow" });

    expect(made.stdout).toContain(ROUTED);
    expect(made.stderr).toBe("");
  });

  it("keeps no key that it cannot give a timeout", () => {
    const where = fresh();

    const made = gh(where, read, { FAKE_TIMEOUT_EXIT: "1" });

    expect(made.stdout).toContain(OWNER);
    expect(heldKeys(where)).not.toContain("kore-reader-token");
  });
});

const graphql = (query: string, ...fields: string[]): string[] => [
  "api",
  "graphql",
  "-f",
  `query=${query}`,
  ...fields.flatMap((field) => ["-F", field]),
];
const KORE = ["owner=corekraft", "name=kore"];
const BY_VARIABLE =
  "query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }";

describe("the gh wrapper and graphql reads", () => {
  it.each([
    ["repository variables", graphql(BY_VARIABLE, ...KORE)],
    [
      "a literal allowed repository",
      graphql('{ repository(owner:"corekraft" name:"undercurrent") { id } }'),
    ],
  ])("routes a query that names %s to the reader token", (_case, args) => {
    expect(gh(fresh(), args).stdout).toContain(ROUTED);
  });

  it.each([
    [
      "another repository in its text",
      graphql('{ repository(owner: "other", name: "repo") { id } }', ...KORE),
    ],
    [
      "an allowed and another repository",
      graphql(
        '{ a: repository(owner: "corekraft", name: "kore") { id } b: repository(owner: "other", name: "repo") { id } }',
      ),
    ],
    [
      "another repository through other variables",
      graphql(
        "query($o: String!, $n: String!) { repository(owner: $o, name: $n) { id } }",
        ...KORE,
        "o=other",
        "n=repo",
      ),
    ],
    [
      "a search",
      graphql(
        '{ search(query: "repo:other/repo", type: ISSUE, first: 1) { issueCount } }',
        ...KORE,
      ),
    ],
    ["a node by id", graphql('{ node(id: "R_x") { id } }', ...KORE)],
    ["no repository", graphql("{ rateLimit { remaining } }", ...KORE)],
  ])("keeps a query with %s on the current login", (_case, args) => {
    const where = fresh();

    expect(gh(where, args).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });
});

const ALLOWED_CALL = 'repository(owner: "corekraft", name: "kore") { id }';

describe("the gh wrapper and reads that could reach past the allow list", () => {
  it.each([
    [
      "a comment before a search's arguments",
      graphql(
        `{ ${ALLOWED_CALL} search # x\n(query: "a", type: ISSUE) { issueCount } }`,
      ),
    ],
    [
      "a comma before a node's arguments",
      graphql(`{ ${ALLOWED_CALL} node,(id: "R_x") { id } }`),
    ],
    [
      "a root field other than a repository",
      graphql(`{ ${ALLOWED_CALL} gist(name: "x") { id } }`),
    ],
    [
      "an aliased root field",
      graphql(`{ ${ALLOWED_CALL} repository: meta { id } }`),
    ],
    [
      "a fragment on the root",
      graphql(`{ ...F ${ALLOWED_CALL} } fragment F on Query { meta { id } }`),
    ],
    ["a repeated field key", graphql(BY_VARIABLE, ...KORE, "owner=other")],
    [
      "a parent segment in the path",
      ["api", "repos/corekraft/kore/../../../user"],
    ],
    ["a dot segment in the path", ["api", "repos/corekraft/kore/./contents"]],
    ["an encoded dot in the path", ["api", "repos/corekraft/kore/%2e%2e/x"]],
  ])("keeps a call with %s on the current login", (_case, args) => {
    const where = fresh();

    expect(gh(where, args).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });

  it("keeps a call with a repository flag inside a flag group on the current login", () => {
    const where = fresh();
    const made = gh(where, ["pr", "view", "1", "-cR", "other/repo"], {
      GH_REPO: "corekraft/kore",
    });

    expect(made.stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });
});

describe("the gh wrapper and reads that only look unusual", () => {
  it.each([
    [
      "aliases, commas and nested fields",
      graphql(
        `
          query Q($owner: String!, $name: String!) {
            a: repository(owner: $owner, name: $name) {
              pullRequests(first: 1, states: OPEN) {
                nodes {
                  number
                }
              }
            }
            rateLimit {
              remaining
            }
          }
        `,
        ...KORE,
      ),
    ],
    [
      "a query string on the path",
      ["api", "repos/corekraft/kore/commits?path=a/../b"],
    ],
  ])("routes a read with %s to the reader token", (_case, args) => {
    expect(gh(fresh(), args).stdout).toContain(ROUTED);
  });
});
