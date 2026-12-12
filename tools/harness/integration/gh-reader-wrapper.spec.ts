import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  GITHUB_TOKEN_LIFETIME_SECONDS,
  READER_TOKEN,
  box,
  filesHolding,
  forgetToken,
  gh,
  mints,
  removeBox,
  timeouts,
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

describe("the gh wrapper while the reader is off", () => {
  it("sends a known read to the current login", () => {
    const where = fresh("off");

    const result = gh(where, ["pr", "view", "1", "-R", "corekraft/kore"]);

    expect(result.stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });
});

describe("the gh wrapper while the reader is on", () => {
  it.each([
    ["pr", "view", "1", "-R", "corekraft/kore"],
    ["pr", "list", "--repo", "corekraft/kore", "--json", "number"],
    ["pr", "diff", "1", "--repo=corekraft/undercurrent"],
    ["pr", "checks", "1", "-R", "corekraft/kore"],
    ["issue", "view", "7", "-R", "corekraft/kore"],
    ["issue", "list", "-R", "corekraft/kore"],
    ["run", "view", "9", "-R", "corekraft/kore"],
    ["run", "list", "-R", "corekraft/kore"],
    ["workflow", "list", "-R", "corekraft/kore"],
    ["release", "list", "-R", "corekraft/kore"],
    ["label", "list", "-R", "corekraft/kore"],
    ["api", "repos/corekraft/kore/pulls/1", "--jq", ".state"],
    [
      "api",
      "--method",
      "GET",
      "repos/corekraft/kore/pulls",
      "-f",
      "state=open",
    ],
    ["api", "--paginate", "/repos/corekraft/undercurrent/issues"],
    ["api", "rate_limit"],
    [
      "api",
      "graphql",
      "-f",
      "query=query($owner:String!){repository(owner:$owner){id}}",
      "-f",
      "owner=corekraft",
      "-f",
      "name=kore",
    ],
  ])("sends the known read gh %s to the reader token", (...args) => {
    const where = fresh();

    expect(gh(where, args).stdout).toContain(ROUTED);
  });

  it.each([
    ["pr", "merge", "1", "--squash", "-R", "corekraft/kore"],
    ["pr", "create", "--title", "x", "-R", "corekraft/kore"],
    ["pr", "comment", "1", "-b", "x", "-R", "corekraft/kore"],
    ["pr", "view", "1", "--web", "-R", "corekraft/kore"],
    ["issue", "close", "7", "-R", "corekraft/kore"],
    ["run", "rerun", "9", "-R", "corekraft/kore"],
    ["auth", "token"],
    ["auth", "git-credential", "get"],
    ["repo", "clone", "corekraft/kore"],
    ["api", "-X", "POST", "repos/corekraft/kore/issues", "--input", "-"],
    ["api", "repos/corekraft/kore/issues", "-f", "title=x"],
    ["api", "--method", "DELETE", "repos/corekraft/kore/issues/1"],
    ["api", "repos/corekraft/kore/issues", "--input", "body.json"],
    ["api", "-H", "Authorization: token x", "repos/corekraft/kore/pulls"],
    ["api", "user"],
    [
      "api",
      "graphql",
      "-f",
      'query=mutation{addStar(input:{starrableId:"x"}){clientMutationId}}',
      "-f",
      "owner=corekraft",
      "-f",
      "name=kore",
    ],
    ["api", "graphql", "-f", "query=query{viewer{login}}"],
    ["api", "graphql", "-F", "query=@query.graphql", "-f", "owner=corekraft"],
  ])("keeps gh %s on the current login", (...args) => {
    const where = fresh();

    expect(gh(where, args).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });

  it("keeps a read of a repository the App is not installed on on the current login", () => {
    const where = fresh();

    expect(
      gh(where, ["pr", "view", "1", "-R", "corekraft/other"]).stdout,
    ).toContain(OWNER);
    expect(
      gh(where, ["pr", "view", "1", "-R", "someone/kore"]).stdout,
    ).toContain(OWNER);
    expect(gh(where, ["api", "repos/someone/kore/pulls/1"]).stdout).toContain(
      OWNER,
    );
    expect(
      gh(where, [
        "api",
        "graphql",
        "-f",
        "query=query{x}",
        "-f",
        "owner=someone",
        "-f",
        "name=kore",
      ]).stdout,
    ).toContain(OWNER);
  });

  it("reads the repository from the working directory when the call names none", () => {
    const where = fresh();
    const inside = join(where.root, "inside");
    const outside = join(where.root, "outside");
    for (const [directory, remote] of [
      [inside, "https://github.com/corekraft/kore.git"],
      [outside, "git@github.com:someone/else.git"],
    ] as const) {
      mkdirSync(directory);
      execFileSync("git", ["init", "--quiet"], { cwd: directory });
      execFileSync("git", ["remote", "add", "origin", remote], {
        cwd: directory,
      });
    }

    expect(gh(where, ["pr", "view", "1"], {}, inside).stdout).toContain(ROUTED);
    expect(gh(where, ["pr", "view", "1"], {}, outside).stdout).toContain(OWNER);
    expect(
      gh(where, ["api", "repos/{owner}/{repo}/pulls/1"], {}, inside).stdout,
    ).toContain(ROUTED);
  });

  it.each([["GH_TOKEN"], ["GITHUB_TOKEN"], ["GH_ENTERPRISE_TOKEN"]])(
    "leaves a call alone when the caller already chose an identity in %s",
    (variable) => {
      const where = fresh();

      const result = gh(where, ["pr", "view", "1", "-R", "corekraft/kore"], {
        [variable]: "ghs_chosen",
      });

      expect(result.stdout).not.toContain(READER_TOKEN);
      expect(mints(where)).toBe(0);
    },
  );

  it("passes the exit code and the output of the real gh through", () => {
    const where = fresh();

    const result = gh(where, ["pr", "view", "1", "-R", "corekraft/kore"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("args=pr view 1 -R corekraft/kore");
  });
});

describe("the gh wrapper's token", () => {
  const read = ["pr", "view", "1", "-R", "corekraft/kore"];

  it("mints once and reuses the held token for the next calls", () => {
    const where = fresh();

    gh(where, read);
    gh(where, read);
    gh(where, read);

    expect(mints(where)).toBe(1);
  });

  it("holds the token for less than its lifetime, so it renews before GitHub expires it", () => {
    const where = fresh();

    gh(where, read);

    const [held] = timeouts(where);
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(GITHUB_TOKEN_LIFETIME_SECONDS);
  });

  it("mints a new token once the held one has expired", () => {
    const where = fresh();
    gh(where, read);

    forgetToken(where);
    const result = gh(where, read);

    expect(mints(where)).toBe(2);
    expect(result.stdout).toContain(ROUTED);
  });

  it("never writes the token to a file of its own", () => {
    const where = fresh();

    gh(where, read);

    expect(filesHolding(where, READER_TOKEN)).toEqual([]);
  });
});

describe("the gh wrapper when the reader token is not available", () => {
  const read = ["pr", "view", "1", "-R", "corekraft/kore"];

  it("falls back to the current login and says how to fix it", () => {
    const where = fresh();
    execFileSync("touch", [where.mintFails]);

    const result = gh(where, read);

    expect(result.stdout).toContain(OWNER);
    expect(result.stderr).toContain("gh-reader");
    expect(result.stderr).toContain("harness gh-reader token");
    expect(result.stderr).toContain("Could not mint");
  });

  it("does not try to mint again straight after a failure", () => {
    const where = fresh();
    execFileSync("touch", [where.mintFails]);

    gh(where, read);
    gh(where, read);

    expect(mints(where)).toBe(1);
  });

  it("falls back to the current login when keyctl is missing and names the package", () => {
    const where = fresh();

    const result = gh(where, read, { PATH: "/usr/bin:/bin" });

    expect(result.stdout).toContain(OWNER);
    expect(result.stderr).toContain("keyutils");
  });
});

describe("the gh wrapper's configuration", () => {
  it("reads its defaults from the configuration file the Ansible role renders", () => {
    const where = fresh();
    const config = join(where.root, "gh-reader.conf");
    writeFileSync(
      config,
      [
        ': "${KORE_GH_READER:=on}"',
        `: "\${KORE_GH_REAL:=${where.env["KORE_GH_REAL"]}}"`,
        `: "\${KORE_GH_READER_MINT:=${where.env["KORE_GH_READER_MINT"]}}"`,
        "",
      ].join("\n"),
    );
    delete where.env["KORE_GH_READER"];
    where.env["KORE_GH_READER_CONFIG"] = config;

    const result = gh(where, ["pr", "view", "1", "-R", "corekraft/kore"]);

    expect(result.stdout).toContain(ROUTED);
  });

  it("lets the environment of one lane override the rendered default", () => {
    const where = fresh();
    const config = join(where.root, "gh-reader.conf");
    writeFileSync(config, ': "${KORE_GH_READER:=on}"\n');
    where.env["KORE_GH_READER_CONFIG"] = config;

    const result = gh(where, ["pr", "view", "1", "-R", "corekraft/kore"], {
      KORE_GH_READER: "off",
    });

    expect(result.stdout).toContain(OWNER);
  });
});
