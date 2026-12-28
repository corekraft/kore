import { describe, expect, it } from "vitest";
import { unsafeTextsOf } from "./lane-publish.js";
import {
  HANDOFF,
  OWNER,
  STALE,
  STATE,
  TOKEN,
  reading,
  refusal,
  section,
  type Fake,
} from "./lane-publish-support.js";

const UNCLEAN =
  "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit` or a terminal name. Remove a token, an owner name, an email address, a network address or a file path, and reword a word that starts with / or a web address that is not an allowed link of https://github.com/corekraft/kore/. Then run the command again:\n";

describe("the checks before a lane record leaves the host", () => {
  it.each([
    "read /srv/invented/notes",
    "read ~/invented",
    "read tools/invented/src",
    "read notes/invented.md",
    "mail someone@example.test",
    `${"a ".repeat(60)}/srv/invented`,
    "read [/invented-notes]",
    "read </invented-notes>",
    "read first,/invented-notes",
    "/invented-notes",
    "read https://example.test/invented",
    "read https://github.com.example.test",
    "read https://github.com/other/invented",
    "read https://github.com/corekraft",
    "read https://github.com/corekraft,/invented-notes",
  ])("refuses %j and names the field and the rule", async (text) => {
    const outcome = await reading({ handoff: section(`Now: ${text}`) }).run();

    expect(outcome).toEqual(refusal(`${UNCLEAN}$.now: path or address rule`));
  });

  it("refuses when the owner-name and token check fails and names no field", async () => {
    const outcome = await reading({ redaction: "node: not found" }).run();

    expect(outcome).toEqual({
      ok: false,
      stderr: [
        expect.stringMatching(
          /^check-factory-redaction\.mjs exited 1 and named no field, so nothing is posted\. /,
        ),
      ],
    });
  });

  it("gives each run its own check files, so that two runs in one checkout share none", async () => {
    const lane = reading();

    await Promise.all([lane.run(), lane.run()]);

    expect(lane.checked).toHaveLength(4);
    expect(new Set(lane.checked).size).toBe(4);
  });

  it("refuses with the pointers of the schema check", async () => {
    const outcome = await reading({ schema: "Fix these:\n$.asks\n" }).run();

    expect(outcome).toEqual({ ok: false, stderr: ["Fix these:\n$.asks\n"] });
  });
});

describe("the texts of a lane at the owner-name and token check", () => {
  it.each<[string, Fake]>([
    ["$.goal", { handoff: `## Cockpit\nGoal: ${OWNER}\nNow: A step` }],
    ["$.now", { handoff: section(`Now: use ${TOKEN}`) }],
    [
      "$.blockers[0].text",
      { handoff: section("Now: A step", `Blocker: wait for ${OWNER}`) },
    ],
    [
      "$.asks[0].text",
      { handoff: section("Now: A step", `Ask owner-main: use ${TOKEN}`) },
    ],
    [
      "$.asks[0].to",
      { handoff: section("Now: A step", `Ask ${OWNER}: an invented ask`) },
    ],
    [
      "$.pulls[0].waitingOn",
      { handoff: section("Now: A step", `Pull #11 waits on ${OWNER}`) },
    ],
  ])(
    "refuses an owner name or a token in %s, and leaves no scratch file",
    async (field, fake) => {
      const lane = reading(fake);

      expect(await lane.run()).toEqual(
        refusal(`${UNCLEAN}${field}: owner name or secret rule`),
      );
      expect([...lane.files.keys()]).toEqual([STATE, STALE, HANDOFF]);
    },
  );
});

describe("a check that does not answer, or answers without a field", () => {
  it("has 60 seconds for the pull query and for each check", async () => {
    const reader = reading();

    await reader.run();

    expect(reader.limits).toEqual([60_000, 60_000, 60_000]);
  });

  const REDACTION = "check-factory-redaction.mjs";
  const silentIn = (script: string) =>
    `node apps/undercurrent/schema/${script} did not answer in 60 seconds`;

  it.each([
    [REDACTION, { silent: REDACTION }, silentIn(REDACTION)],
    ["check-cli.mjs", { silent: "check-cli.mjs" }, silentIn("check-cli.mjs")],
    [
      REDACTION,
      { redaction: "node: not found" },
      `${REDACTION} exited 1 and named no field`,
    ],
    [
      "check-cli.mjs",
      { schema: "node: not found" },
      "check-cli.mjs exited 1 and named no field",
    ],
  ] as const)(
    "keeps the file it checked and names the whole command: %s",
    async (script, fake, cause) => {
      const reader = reading(fake);

      const outcome = await reader.run();

      const [kept] = [...reader.files.keys()].filter((path) =>
        path.startsWith("/repo/.kore/cockpit/"),
      );
      const said = outcome.ok ? "" : outcome.stderr.join("");
      expect(said).toContain(
        `${cause}, so nothing is posted. The file it checked is kept. Run \`node /repo/apps/undercurrent/schema/${script} `,
      );
      expect(said).toContain(
        `${kept}\` to see why, delete ${kept}, then run the command again.`,
      );
    },
  );
});

describe("the rules that refuse a free text", () => {
  it("names the field and the rule of each refused text, and never the text", async () => {
    const input = {
      fs: { writeFile: async () => {}, remove: async () => {} },
      runner: {
        run: async () => ({ code: 1, stdout: "", stderr: "$.owner[1].text\n" }),
      },
      root: "/repo",
    };
    const texts: [string, string][] = [
      ["$.first", "read /srv/invented/notes"],
      ["$.second", "an invented secret shape"],
      ["$.third", "clean"],
    ];

    expect(await unsafeTextsOf(input, texts, "texts.json")).toEqual([
      { pointer: "$.first", rule: "path or address" },
      { pointer: "$.second", rule: "owner name or secret" },
    ]);
  });

  it("refuses a network address, a local host name and a long run, and takes an allowed link", async () => {
    const input = {
      fs: { writeFile: async () => {}, remove: async () => {} },
      runner: {
        run: async () => ({ code: 0, stdout: "", stderr: "" }),
      },
      root: "/repo",
    };
    const texts: [string, string][] = [
      ["$.address", ["call 10.20.", "30.40"].join("")],
      ["$.name", ["call db.", "internal"].join("")],
      ["$.run", "abcdef1234".repeat(4)],
      ["$.link", "see https://github.com/corekraft/kore/issues/1"],
    ];

    expect(await unsafeTextsOf(input, texts, "texts.json")).toEqual([
      { pointer: "$.address", rule: "path or address" },
      { pointer: "$.name", rule: "path or address" },
      { pointer: "$.run", rule: "owner name or secret" },
    ]);
  });
});
