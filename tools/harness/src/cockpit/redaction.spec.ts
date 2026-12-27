import { describe, expect, it } from "vitest";
import examples from "../../../../apps/undercurrent/schema/text-examples.json" with { type: "json" };
import { findBrokenRules, findSecrets, isLeftOutLink } from "./redaction.js";

const RESOLVES_OUTSIDE_CORE = [
  "https://github.com/corekraft/../other/invented",
  "https://github.com/corekraft/%2e%2e/other/invented",
  "https://github.com/corekraft/%2E%2E/other/invented",
  "https://github.com/corekraft/%2E./other/invented",
  "https://github.com/corekraft/..\\other\\invented",
  "https://github.com/corekraft/é/%2e%2e/%2e%2e/other/invented",
];

const PLAIN_CORE = [
  "https://github.com/corekraft/kore/pull/11",
  "https://github.com/corekraft/kore/pull/11.",
  "https://github.com/corekraft/kore/pull/11,",
];

function scan(text: string): string[] {
  return findSecrets(JSON.parse(text));
}

describe("findSecrets refuses a secret in an idea title", () => {
  it("refuses a snapshot that holds a GitHub token", () => {
    expect(
      scan(
        '{"services":[{"name":"undercurrent","ideas":[{"title":"Deploy with ghp_abc123"}]}]}',
      ),
    ).toEqual(["$.services[0].ideas[0].title"]);
  });

  it("refuses a snapshot that holds a fine-grained GitHub token", () => {
    expect(
      scan(
        '{"services":[{"name":"undercurrent","ideas":[{"title":"Use github_pat_11ABC"}]}]}',
      ),
    ).toEqual(["$.services[0].ideas[0].title"]);
  });

  it("refuses a snapshot that holds key material", () => {
    expect(
      scan(
        '{"services":[{"name":"undercurrent","ideas":[{"title":"-----BEGIN OPENSSH PRIVATE KEY-----"}]}]}',
      ),
    ).toEqual(["$.services[0].ideas[0].title"]);
  });

  it("refuses a snapshot that holds a home-directory path under /home/", () => {
    expect(
      scan(
        '{"services":[{"name":"undercurrent","ideas":[{"title":"Read /home/agent/notes"}]}]}',
      ),
    ).toEqual(["$.services[0].ideas[0].title"]);
  });

  it("refuses a snapshot that holds a home-directory path under /Users/", () => {
    expect(
      scan(
        '{"services":[{"name":"undercurrent","ideas":[{"title":"Open /Users/jun/work"}]}]}',
      ),
    ).toEqual(["$.services[0].ideas[0].title"]);
  });

  it("refuses a snapshot that holds a path that starts with ~/", () => {
    expect(
      scan(
        '{"services":[{"name":"undercurrent","ideas":[{"title":"Keep ~/.ssh/config"}]}]}',
      ),
    ).toEqual(["$.services[0].ideas[0].title"]);
  });
});

describe("findSecrets refuses a secret wherever it sits", () => {
  it("refuses a token in a plan step title", () => {
    expect(
      scan(
        '{"plans":[{"service":"undercurrent","steps":[{"title":"Rotate ghp_abc123 now"}]}]}',
      ),
    ).toEqual(["$.plans[0].steps[0].title"]);
  });

  it("refuses a private path in the before text of a change", () => {
    expect(
      scan(
        '{"changes":[{"subjectKey":"undercurrent:idea:01JABCDEFGHJKMNPQRSTVWXYZ0","kind":"changed","before":"Read /home/agent/notes.md","after":"Read the notes"}]}',
      ),
    ).toEqual(["$.changes[0].before"]);
  });

  it("finds a token inside an array of strings", () => {
    expect(scan('{"tags":["ok","ghp_x"]}')).toEqual(["$.tags[1]"]);
  });

  it("refuses a token when the snapshot is a bare string", () => {
    expect(scan('"ghp_abc123"')).toEqual(["$"]);
  });

  it("reports a string that holds two rejected patterns once", () => {
    expect(scan('{"title":"ghp_abc and /home/agent"}')).toEqual(["$.title"]);
  });

  it("reports every refused string in document order", () => {
    expect(
      scan(
        '{"services":[{"title":"ghp_a"},{"title":"clean"},{"title":"-----BEGIN KEY"}]}',
      ),
    ).toEqual(["$.services[0].title", "$.services[2].title"]);
  });
});

describe("findSecrets judges a path by where it starts", () => {
  it.each([
    "read [/invented-notes]",
    "read </invented-notes>",
    "read first,/invented-notes",
    "https://github.com/other/invented",
  ])("refuses %j", (title) => {
    expect(findSecrets({ title })).toEqual(["$.title"]);
  });

  it.each([
    "infra/plans/invented.md",
    "https://github.com/corekraft/kore/pull/11",
  ])("passes %j", (title) => {
    expect(findSecrets({ title })).toEqual([]);
  });
});

describe("findSecrets refuses each path form in a title", () => {
  it.each(["read /été", "read /$HOME", "http://[::1]", "https://éxample.test"])(
    "refuses a path form, case %#",
    (title) => {
      expect(findSecrets({ title })).toEqual(["$.title"]);
    },
  );
});

describe("findSecrets passes what holds no secret", () => {
  it("passes a clean snapshot", () => {
    expect(
      scan(
        '{"generatedAt":"2026-12-16T09:00:00Z","services":[{"name":"undercurrent","ideas":[{"title":"Show the cockpit","flag":"undercurrent-cockpit-screen","stage":"building","state":"building","blocked":null,"moneyAsk":false,"asOf":"2026-12-16T09:00:00Z"}]}]}',
      ),
    ).toEqual([]);
  });

  it("ignores numbers, booleans and null", () => {
    expect(scan('{"count":14,"ok":true,"parent":null,"sinceHours":3}')).toEqual(
      [],
    );
  });

  it("passes text that only looks like a rejected pattern", () => {
    expect(
      scan('{"name":"github-sync","note":"the link start/homepage"}'),
    ).toEqual([]);
  });
});

describe("findSecrets reads keys and values", () => {
  const address = ["10.20.", "30.40"].join("");
  const commit = "0123456789abcdef".repeat(3).slice(0, 40);

  it("refuses a key and gives its place, never the key", () => {
    expect(findSecrets({ uptime: { ok: 1, [address]: 2 } })).toEqual([
      "$.uptime.<key 2>",
    ]);
  });

  it("gives the place of a value below a refused key without the key", () => {
    expect(findSecrets({ [address]: { title: address } })).toEqual([
      "$.<key 1>",
      "$.<key 1>.title",
    ]);
  });

  it("passes a commit in each commit field of the layout", () => {
    const release = { nonprodCommit: commit, mainHead: commit };

    expect(findSecrets({ release })).toEqual([]);
  });

  it("refuses a commit in a text", () => {
    expect(findSecrets({ title: `built ${commit}` })).toEqual(["$.title"]);
  });
});
describe("findSecrets judges a web address by where it resolves", () => {
  it.each(RESOLVES_OUTSIDE_CORE)("refuses a web address, case %#", (title) => {
    expect(findSecrets({ title })).toEqual(["$.title"]);
  });

  it.each(PLAIN_CORE)(
    "passes a plain corekraft web address, case %#",
    (title) => {
      expect(findSecrets({ title })).toEqual([]);
    },
  );
});

describe("findSecrets keeps the text that follows a corekraft web address", () => {
  it.each([
    "https://github.com/corekraft/kore/pull/11,/invented",
    "https://github.com/corekraft/kore/pull/11)/invented",
    "https://github.com/corekraft/kore/pull/11?/invented",
    "https://github.com/corekraft/kore/pull/11=/invented",
  ])("refuses a path after a corekraft web address, case %#", (title) => {
    expect(findSecrets({ title })).toEqual(["$.title"]);
  });
});

describe("findSecrets judges a whole web address, through an inner https:", () => {
  it.each([
    "https://github.com/corekraft/kore/https:x/%2e%2e/%2e%2e/%2e%2e/other/invented",
    "https://github.com/corekraft/kore/https:x/%2E%2E/%2E%2E/%2E%2E/other/invented",
    "https://github.com/corekraft/kore/pull/11https:x/%2e%2e/%2e%2e/%2e%2e/%2e%2e/other/invented",
    "https://github.com/corekraft/kore/https:x/../../../other/invented",
  ])("refuses a web address that resolves outside, case %#", (title) => {
    expect(findSecrets({ title })).toEqual(["$.title"]);
  });
});

describe("findSecrets judges each web address joined to another", () => {
  it.each([
    "https://github.com/corekraft/kore/pull/11,https://github.com/other/invented",
    "https://github.com/corekraft/kore/pull/11https://github.com/other/invented",
    "https://github.com/corekraft/kore/pull/11,https://github.com/corekraft/../other/invented",
    "https://github.com/corekraft/kore/pull/11https://github.com/corekraft/%2e%2e/other/invented",
  ])("refuses a second web address of another owner, case %#", (title) => {
    expect(findSecrets({ title })).toEqual(["$.title"]);
  });

  it.each([
    "https://github.com/corekraft/kore/pull/11,https://github.com/corekraft/kore/pull/12",
  ])(
    "passes two corekraft web addresses joined by a comma, case %#",
    (title) => {
      expect(findSecrets({ title })).toEqual([]);
    },
  );

  it.each([
    "https://github.com/corekraft/kore/pull/11https://github.com/corekraft/kore/pull/12",
  ])(
    "refuses two corekraft web addresses joined with no separator, case %#",
    (title) => {
      expect(findSecrets({ title })).toEqual(["$.title"]);
    },
  );
});

describe("findSecrets judges each spelling of a web address", () => {
  it.each([
    "https:\\\\github.com\\other\\invented",
    "https:\\github.com\\other\\invented",
    "https:github.com/other/invented",
    "HTTPS:\\\\GitHub.com\\other\\invented",
    "https:\\\\github.com\\corekraft\\..\\other\\invented",
  ])("refuses a web address that resolves outside, case %#", (title) => {
    expect(findSecrets({ title })).toEqual(["$.title"]);
  });

  it.each([
    "https://github.com/corekraft/kore/pull/11,https:\\\\github.com\\other\\invented",
    "https://github.com/corekraft/kore/pull/11,https:github.com/other/invented",
  ])("refuses a second web address of another owner, case %#", (title) => {
    expect(findSecrets({ title })).toEqual(["$.title"]);
  });

  it.each(["https:github.com/corekraft/kore/pull/11"])(
    "refuses a corekraft web address without the double slash, case %#",
    (title) => {
      expect(findSecrets({ title })).toEqual(["$.title"]);
    },
  );

  it.each(["https:\\\\github.com\\corekraft\\kore\\pull\\11"])(
    "refuses a corekraft web address written with backslashes, case %#",
    (title) => {
      expect(findSecrets({ title })).toEqual(["$.title"]);
    },
  );
});

describe("isLeftOutLink leaves out a value that is not a readable web address", () => {
  it.each(["github.com/corekraft/kore", "https://"])(
    "leaves out the value, case %#",
    (url) => {
      expect(isLeftOutLink(url)).toBe(true);
    },
  );
});

interface LinkExample {
  isLink?: boolean;
  parts: string[];
}

const linkForms: LinkExample[] = examples.refused;
const allowedLinks: LinkExample[] = examples.allowed;

describe("isLeftOutLink leaves out each web address that is not an allowed link", () => {
  it.each(
    linkForms
      .filter((each) => each.isLink === true)
      .map((each) => each.parts.join("")),
  )("leaves out %j", (url) => {
    expect(isLeftOutLink(url)).toBe(true);
  });

  it.each(
    allowedLinks
      .filter((each) => each.isLink === true)
      .map((each) => each.parts.join("")),
  )("keeps the allowed link %j", (url) => {
    expect(isLeftOutLink(url)).toBe(false);
  });
});

describe("findBrokenRules names the rule that refuses each path", () => {
  const address = ["10.20.", "30.40"].join("");

  it("names the ipv4 rule for a network address", () => {
    expect(findBrokenRules({ title: `Reach ${address} first` })).toEqual(
      new Map([["$.title", ["ipv4"]]]),
    );
  });

  it("names each rule that one path breaks, in the order of the list", () => {
    expect(findBrokenRules({ title: "Read /home/agent/notes" })).toEqual(
      new Map([["$.title", ["home-path", "path-start"]]]),
    );
  });

  it("names the rule of a refused key, and gives the place of the key", () => {
    expect(findBrokenRules({ [address]: 1 })).toEqual(
      new Map([["$.<key 1>", ["ipv4"]]]),
    );
  });

  it("names no rule for a clean title", () => {
    expect(findBrokenRules({ title: "Show the cockpit" })).toEqual(new Map());
  });
});
