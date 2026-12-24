import { beforeEach, describe, expect, it, vi } from "vitest";
import { readReleaseConfig } from "./release-config.js";
import { proveNotes } from "./release-notes.js";
import { proveOrigin } from "./release-origin.js";
import {
  manifestVersion,
  proveRelease,
  type ReleaseFacts,
} from "./release-proof.js";
import { ReleaseRefusal } from "./release-refusal.js";
import { proveVersion } from "./release-version.js";
import {
  BASE_SHA,
  CHORE,
  FEAT,
  FOOTER,
  H_SHA,
  HEADER,
  HEADING,
  MANIFEST_FILE,
  OLD_CHANGELOG,
  REPO,
  SECTION,
  SECTIONS,
  bodyOf,
  changelogWith,
  facts,
  manifest,
} from "./release-support.js";

vi.mock("./release-config.js");
vi.mock("./release-notes.js");
vi.mock("./release-origin.js");
vi.mock("./release-version.js");

const PASS = { ok: true, paths: [MANIFEST_FILE, "CHANGELOG.md"] };

const proofOf = (overrides: Partial<ReleaseFacts>) =>
  proveRelease(facts(overrides));

const fails = (rule: number, reason: string) => ({ ok: false, rule, reason });

const pullWith = (change: Partial<ReleaseFacts["pull"]>) => ({
  pull: { ...facts().pull, ...change },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readReleaseConfig).mockReturnValue({
    patchForFeature: false,
    sections: SECTIONS,
    header: HEADER,
    footer: FOOTER,
  });
});

describe("the release content proof", () => {
  it("proves both files when the version, title, body and section match the commits since the last release", () => {
    expect(proveRelease(facts())).toEqual(PASS);
    expect(proveOrigin).toHaveBeenCalledWith(facts(), "0.52.0");
    expect(readReleaseConfig).toHaveBeenCalledWith(facts().config);
    expect(proveVersion).toHaveBeenCalledWith(
      [CHORE, FEAT],
      { old: "0.51.0", next: "0.52.0" },
      false,
    );
    expect(proveNotes).toHaveBeenCalledWith({
      repo: REPO,
      commits: [CHORE, FEAT],
      sections: SECTIONS,
      heading: HEADING,
      section: SECTION,
    });
  });

  it("reads the date of the head commit in UTC", () => {
    const head = { ...facts().head, committedAt: "2026-12-06T23:30:00-02:00" };

    expect(proofOf({ head })).toEqual(PASS);
    expect(proveNotes).toHaveBeenCalledWith(
      expect.objectContaining({ heading: HEADING }),
    );
  });

  it.each([
    ["the origin", proveOrigin, 2],
    ["the version", proveVersion, 9],
    ["the notes", proveNotes, 13],
    ["the config", readReleaseConfig, 19],
  ])("reports a refusal of %s with its rule", (_, unit, rule) => {
    vi.mocked(unit).mockImplementation(() => {
      throw new ReleaseRefusal(rule, "refused");
    });

    expect(proofOf({})).toEqual(fails(rule, "refused"));
  });

  it("rethrows an error that is not a refusal", () => {
    vi.mocked(proveOrigin).mockImplementation(() => {
      throw new TypeError("broken");
    });

    expect(() => proofOf({})).toThrow(new TypeError("broken"));
  });

  it("reports the first rule that fails", () => {
    vi.mocked(proveOrigin).mockImplementation(() => {
      throw new ReleaseRefusal(2, "first");
    });

    expect(proofOf(pullWith({ title: "x" }))).toEqual(fails(2, "first"));
    expect(proveNotes).not.toHaveBeenCalled();
  });

  it("proves a clean release after a refusal in the test before", () => {
    expect(proofOf({})).toEqual(PASS);
  });
});

describe("rule 5, the manifest", () => {
  it.each([
    ['{\n  ".": "0.52.0",\n  "tools": "1.0.0"\n}\n'],
    ['{".": "0.52.0"}\n'],
    [manifest("0.51.0")],
    [manifest("next")],
    ["not json"],
  ])("refuses the head manifest %j", (text) => {
    expect(proofOf({ atHead: { ...facts().atHead, manifest: text } })).toEqual(
      fails(
        5,
        "the head manifest is not the manifest on main with only the version changed",
      ),
    );
  });

  it("refuses when main holds no version to start from", () => {
    const empty = { manifest: "{}\n", changelog: OLD_CHANGELOG };

    expect(proofOf({ atMain: empty, atParent: empty })).toEqual(
      fails(5, `main holds no version in ${MANIFEST_FILE}`),
    );
  });

  it.each([
    [manifest("0.51.0"), "0.51.0"],
    [undefined, undefined],
    ["null", undefined],
    ["{", undefined],
    ['{".": 3}', undefined],
    [manifest("1.0.0-rc.1"), undefined],
  ])("reads the version of the manifest %j", (text, version) => {
    expect(manifestVersion(text)).toBe(version);
  });
});

describe("rule 6, the changelog", () => {
  it.each([
    ["changes an old byte", changelogWith(SECTION).replace("* x", "* y")],
    ["appends the section", `${OLD_CHANGELOG}\n${SECTION}\n\n`],
    [
      "changes the title",
      changelogWith(SECTION).replace("# Changelog", "# Log"),
    ],
    ["adds an empty line", changelogWith(`${SECTION}\n`)],
    ["inserts nothing", OLD_CHANGELOG],
    ["is gone", undefined],
  ])("refuses a head changelog that %s", (_, changelog) => {
    expect(proofOf({ atHead: { ...facts().atHead, changelog } })).toEqual(
      fails(
        6,
        "CHANGELOG.md is not the file on main with one section inserted after the title",
      ),
    );
  });
});

describe("rule 7, the tag of the last release", () => {
  it.each([
    [{ tag: H_SHA }, `the tag v0.51.0 points to ${H_SHA}, not to ${BASE_SHA}`],
    [{ tag: undefined }, "the tag v0.51.0 does not exist"],
    [
      { releaseBase: undefined },
      "no commit on main raised the manifest to 0.51.0",
    ],
  ])("refuses %o", (overrides, reason) => {
    expect(proofOf(overrides)).toEqual(fails(7, reason));
  });
});

describe("rule 8, the commit list", () => {
  it("refuses a list that holds fewer commits than the total", () => {
    expect(proofOf({ range: { total: 3, commits: [CHORE, FEAT] } })).toEqual(
      fails(8, "the reader got 2 of the 3 commits since the last release"),
    );
  });
});

describe("rule 17, the title", () => {
  it.each([
    "chore(main): release 0.53.0",
    "chore(main): release 0.52.0 ",
    "chore: release 0.52.0",
  ])("refuses the title %j", (title) => {
    expect(proofOf(pullWith({ title }))).toEqual(
      fails(17, 'the title is not "chore(main): release 0.52.0"'),
    );
  });
});

describe("rule 18, the body", () => {
  const refused = fails(
    18,
    "the body is not the header, the changelog section with each closing word before a ticket replaced by refs, and the footer; re-run the release-please job",
  );

  it("reads CRLF as LF and ignores space around the body", () => {
    const body = `\n${bodyOf(SECTION).replaceAll("\n", "\r\n")}\r\n`;

    expect(proofOf(pullWith({ body }))).toEqual(PASS);
  });

  it.each([
    ["a line after the footer", `${bodyOf(SECTION)}\nSafety pattern: none`],
    ["a line in the notes", bodyOf(`${SECTION}\n* more`)],
    ["another footer", bodyOf(SECTION, "by hand")],
    ["no text", null],
  ])("refuses %s", (_, body) => {
    expect(proofOf(pullWith({ body }))).toEqual(refused);
  });

  it("takes the header and the footer from the config", () => {
    vi.mocked(readReleaseConfig).mockReturnValue({
      patchForFeature: false,
      sections: SECTIONS,
      header: "Release",
      footer: "End",
    });

    expect(
      proofOf(pullWith({ body: bodyOf(SECTION, "End", "Release") })),
    ).toEqual(PASS);
    expect(proofOf({})).toEqual(refused);
  });
});

const CLOSING_WORDS = [
  "close",
  "closes",
  "closed",
  "fix",
  "fixes",
  "fixed",
  "resolve",
  "resolves",
  "resolved",
];

const TICKETS = [
  "#7361",
  "corekraft/kore#7361",
  "https://github.com/corekraft/kore/issues/7361",
  "[#7361](https://github.com/corekraft/kore/issues/7361)",
  "GH-7361",
];

const CLOSING_LINES = CLOSING_WORDS.flatMap((word) =>
  TICKETS.map((ticket) => `* a change, ${word} ${ticket}`),
);

const REWRITTEN_LINES = CLOSING_WORDS.flatMap(() =>
  TICKETS.map((ticket) => `* a change, refs ${ticket}`),
);

const CLOSING_SECTION = `### Bug fixes\n\n${CLOSING_LINES.join("\n")}`;

const REWRITTEN_SECTION = `### Bug fixes\n\n${REWRITTEN_LINES.join("\n")}`;

const withClosingSection = (): Partial<ReleaseFacts> => ({
  atHead: { ...facts().atHead, changelog: changelogWith(CLOSING_SECTION) },
});

describe("rule 18 accepts the body that the closing-words step leaves", () => {
  const refused = fails(
    18,
    "the body is not the header, the changelog section with each closing word before a ticket replaced by refs, and the footer; re-run the release-please job",
  );

  it("proves a body whose section has each closing word, when the body holds the section with each closing word replaced", () => {
    expect(
      proofOf({
        ...withClosingSection(),
        ...pullWith({ body: bodyOf(REWRITTEN_SECTION) }),
      }),
    ).toEqual(PASS);
  });

  it.each([
    ["keeps every closing word", bodyOf(CLOSING_SECTION)],
    [
      "keeps one closing word",
      bodyOf(REWRITTEN_SECTION.replace("refs [#7361]", "closes [#7361]")),
    ],
    [
      "edits a line in another way",
      bodyOf(REWRITTEN_SECTION.replace("a change, refs #7361", "a new change")),
    ],
    ["has no section", bodyOf("")],
  ])("refuses a body that %s", (_, body) => {
    expect(proofOf({ ...withClosingSection(), ...pullWith({ body }) })).toEqual(
      refused,
    );
  });
});
