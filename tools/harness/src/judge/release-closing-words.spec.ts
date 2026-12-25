import { describe, expect, test } from "vitest";
import * as release from "./release-closing-words.js";

const LINK = "https://github.com/corekraft/kore";

const CLOSES_LINE = `* **agent-runtime:** a command reaches the sandbox through the Substrate router, within one deadline for the whole exchange ([#8432](${LINK}/issues/8432)) ([1b43d12](${LINK}/commit/1b43d1234049d4a80d383423c556e904d70bf7da)), closes [#7361](${LINK}/issues/7361)`;

const REPEATED_LINE = `* **secrets:** the worker credential contract names the credential provider as its reader ([#8425](${LINK}/issues/8425)) ([e17d76c](${LINK}/commit/e17d76c53b3f11a9f4412d7404291940e9ce888d)), closes [#8388](${LINK}/issues/8388) [#8388](${LINK}/issues/8388)`;

const PROSE_LINE = `* **agent-runtime:** close the node state and the network of the Agent Substrate workers, off ([#8661](${LINK}/issues/8661)) ([0b695a6](${LINK}/commit/0b695a625a4a72ff4fa8ca1a252a0d3e0586929f)), closes [#8479](${LINK}/issues/8479)`;

const RELEASE_BODY = [
  "---",
  "## [0.85.0](https://github.com/corekraft/kore/compare/v0.84.0...v0.85.0) (2026-12-24)",
  "### Bug fixes",
  REPEATED_LINE,
  "---",
  "Safety pattern: no-behaviour-change",
].join("\n");

const CLOSING_WORDS =
  "close closes closed fix fixes fixed resolve resolves resolved".split(" ");

const TICKET_FORMS = [
  "#7361",
  "corekraft/kore#7361",
  `${LINK}/issues/7361`,
  `${LINK}/pull/7361`,
  `[#7361](${LINK}/issues/7361)`,
  `[7361](${LINK}/issues/7361)`,
  "GH-7361",
];

const NEXT_STEP = "Next step: re-run the release-please job";

function pull(
  number: number,
  body: string,
  labels: string[] = ["autorelease: pending"],
): release.ReleasePullRequest {
  const title = "chore(main): release 0.86.0";
  return {
    number,
    title,
    url: `${LINK}/pull/${number}`,
    body,
    labels: labels.map((name) => ({ name })),
  };
}

function hostOf(
  pulls: release.ReleasePullRequest[],
  stored: (body: string) => Promise<string> = async (body) => body,
): { host: release.ReleasePullRequestsHost; writes: string[] } {
  const writes: string[] = [];
  const host = {
    openReleasePullRequests: async () => pulls,
    updateBody: async (_number: number, body: string) => {
      writes.push(body);
      return stored(body);
    },
  };
  return { host, writes };
}

describe("withoutClosingWords replaces a closing word that a ticket follows, and keeps the ticket", () => {
  test("replaces the closes word of a release line and of a repeated ticket link", () => {
    expect(release.withoutClosingWords(CLOSES_LINE)).toBe(
      CLOSES_LINE.replace("closes [#7361]", "refs [#7361]"),
    );
    expect(release.withoutClosingWords(REPEATED_LINE)).toBe(
      REPEATED_LINE.replace("closes [#8388]", "refs [#8388]"),
    );
  });

  test("replaces every closing word, and every reference form, before a ticket", () => {
    for (const word of CLOSING_WORDS) {
      for (const ticket of TICKET_FORMS) {
        expect(release.withoutClosingWords(`${word} ${ticket}`)).toBe(
          `refs ${ticket}`,
        );
      }
    }
  });

  test("keeps the capital, and prose that no ticket follows", () => {
    expect(release.withoutClosingWords("Closes #7361")).toBe("Refs #7361");
    expect(release.withoutClosingWords(PROSE_LINE)).toBe(
      PROSE_LINE.replace("closes [#8479]", "refs [#8479]"),
    );
  });

  test("keeps every line with no closing reference, so the release markers and headings stay", () => {
    const before = RELEASE_BODY.split("\n");
    const after = release.withoutClosingWords(RELEASE_BODY).split("\n");
    expect(after).toHaveLength(before.length);
    before.forEach((line, index) => {
      if (release.closingReferencesIn(line).length === 0) {
        expect(after[index]).toBe(line);
      }
    });
  });
});

describe("closingReferencesIn finds each closing reference, so a merge closes none after the edit", () => {
  test("finds the closing reference of the release body, and none after the edit", () => {
    expect(release.closingReferencesIn(RELEASE_BODY)).toEqual([
      `closes [#8388](${LINK}/issues/8388)`,
    ]);
    expect(
      release.closingReferencesIn(release.withoutClosingWords(RELEASE_BODY)),
    ).toEqual([]);
  });

  test("finds every closing word in every reference form, and keeps each ticket after the edit", () => {
    const body = CLOSING_WORDS.flatMap((word) =>
      TICKET_FORMS.map((ticket) => `${word} ${ticket}`),
    ).join("\n");
    expect(release.closingReferencesIn(body)).toHaveLength(
      CLOSING_WORDS.length * TICKET_FORMS.length,
    );
    const after = release.withoutClosingWords(body);
    expect(release.closingReferencesIn(after)).toEqual([]);
    for (const ticket of TICKET_FORMS) {
      expect(after).toContain(ticket);
    }
  });
});

describe("removeClosingWords edits each open release pull request that names a ticket", () => {
  test("gets no edit for a pull request without the autorelease label, even with a closing word in its body", async () => {
    const { host, writes } = hostOf([
      pull(8512, RELEASE_BODY, []),
      pull(8513, RELEASE_BODY, ["autorelease: pending"]),
    ]);
    const edited = await release.removeClosingWords(host);
    expect(writes).toEqual([release.withoutClosingWords(RELEASE_BODY)]);
    expect(edited.map((item) => item.number)).toEqual([8513]);
  });

  test("edits the pull request that names a ticket, reports it, and leaves the clean one", async () => {
    const { host, writes } = hostOf([
      pull(8502, "### Bug fixes"),
      pull(8503, RELEASE_BODY),
    ]);
    const edited = await release.removeClosingWords(host);
    expect(writes).toEqual([release.withoutClosingWords(RELEASE_BODY)]);
    expect(edited.map((item) => item.number)).toEqual([8503]);
  });

  test("refuses a stored body that still holds a closing reference, and names the pull request and the next step", async () => {
    const { host } = hostOf(
      [pull(8504, RELEASE_BODY)],
      async () => RELEASE_BODY,
    );
    const run = release.removeClosingWords(host);
    await expect(run).rejects.toBeInstanceOf(release.ReleaseClosingWordsError);
    await expect(release.removeClosingWords(host)).rejects.toThrow(
      `[chore(main): release 0.86.0](${LINK}/pull/8504)`,
    );
    await expect(release.removeClosingWords(host)).rejects.toThrow(NEXT_STEP);
  });

  test("fails with the next step and the cause when GitHub refuses the edit", async () => {
    const { host } = hostOf([pull(8505, RELEASE_BODY)], async () => {
      throw new Error("HTTP 422: Validation Failed");
    });
    await expect(release.removeClosingWords(host)).rejects.toThrow(
      `Cause: HTTP 422: Validation Failed. ${NEXT_STEP}`,
    );
  });

  test("fails with the next step and the cause when the open release pull requests cannot be read", async () => {
    const host = {
      openReleasePullRequests: async (): Promise<
        release.ReleasePullRequest[]
      > => {
        throw new Error("gh: rate limit exceeded");
      },
      updateBody: async (_number: number, body: string) => body,
    };
    await expect(release.removeClosingWords(host)).rejects.toThrow(
      `Cause: gh: rate limit exceeded. ${NEXT_STEP}`,
    );
  });
});

describe("githubReleasePullRequests lists and writes release pull requests through gh", () => {
  test("lists the open release pull requests with the autorelease label, and writes the body with a PATCH", async () => {
    const calls: string[][] = [];
    const host = release.githubReleasePullRequests(
      "corekraft/kore",
      async (args) => {
        calls.push(args);
        return args[0] === "pr"
          ? JSON.stringify([pull(8506, "### Bug fixes")])
          : JSON.stringify({ body: "stored body" });
      },
    );
    expect(await host.openReleasePullRequests()).toEqual([
      pull(8506, "### Bug fixes"),
    ]);
    expect(await host.updateBody(8507, "new body")).toBe("stored body");
    expect(calls.map((args) => args.join(" "))).toEqual([
      "pr list --repo corekraft/kore --state open --head release-please--branches--main --json number,title,url,body,labels",
      "api --method PATCH repos/corekraft/kore/pulls/8507 -f body=new body",
    ]);
  });
});

describe("removeClosingWords keeps its writes safe to repeat, against a host that keeps state", () => {
  function statefulHost(
    initial: release.ReleasePullRequest[],
    failOnce: number[] = [],
  ) {
    const pulls = new Map(initial.map((item) => [item.number, { ...item }]));
    const failing = new Set(failOnce);
    const writes: number[] = [];
    const host: release.ReleasePullRequestsHost = {
      openReleasePullRequests: async () =>
        [...pulls.values()].map((item) => ({ ...item })),
      updateBody: async (number, body) => {
        if (failing.delete(number)) {
          throw new Error("HTTP 502: Bad Gateway");
        }
        const current = pulls.get(number);
        if (current === undefined) {
          throw new Error(`no pull request ${number}`);
        }
        writes.push(number);
        pulls.set(number, { ...current, body });
        return body;
      },
    };
    const bodyOf = (number: number) => pulls.get(number)?.body ?? "";
    return { host, writes, bodyOf };
  }

  test("a second run writes nothing, once the first run has removed the closing words", async () => {
    const { host, writes } = statefulHost([pull(8508, RELEASE_BODY)]);

    await release.removeClosingWords(host);
    const second = await release.removeClosingWords(host);

    expect(writes).toEqual([8508]);
    expect(second).toEqual([]);
  });

  test("a run after a failed second edit finishes the rest, and leaves no closing word", async () => {
    const { host, bodyOf } = statefulHost(
      [pull(8509, RELEASE_BODY), pull(8510, RELEASE_BODY)],
      [8510],
    );

    await expect(release.removeClosingWords(host)).rejects.toThrow(NEXT_STEP);
    expect(release.closingReferencesIn(bodyOf(8510))).not.toEqual([]);

    const again = await release.removeClosingWords(host);

    expect(again.map((item) => item.number)).toEqual([8510]);
    expect(release.closingReferencesIn(bodyOf(8509))).toEqual([]);
    expect(release.closingReferencesIn(bodyOf(8510))).toEqual([]);
  });

  test("a run after a newer body keeps the newer text, and removes only its closing words", async () => {
    const newer = "### Bug fixes\n\n* a newer change, closes #8600";
    const { host, bodyOf } = statefulHost([pull(8511, newer)]);

    await release.removeClosingWords(host);

    expect(bodyOf(8511)).toBe(release.withoutClosingWords(newer));
    expect(bodyOf(8511)).toContain("a newer change");
    expect(release.closingReferencesIn(bodyOf(8511))).toEqual([]);
  });
});

describe("removeClosingWords requires the release pull request that release-please wrote in this run", () => {
  test("fails when release-please wrote pull request 8514, and no open pull request on the release branch with the autorelease label is 8514", async () => {
    const { host, writes } = hostOf([pull(8515, RELEASE_BODY)]);

    await expect(release.removeClosingWords(host, 8514)).rejects.toThrow(
      `#8514`,
    );
    await expect(release.removeClosingWords(host, 8514)).rejects.toThrow(
      "autorelease: pending",
    );
    await expect(release.removeClosingWords(host, 8514)).rejects.toThrow(
      NEXT_STEP,
    );
    expect(writes).toEqual([]);
  });

  test("passes when the pull request release-please wrote is open with the label, and edits it", async () => {
    const { host } = hostOf([pull(8514, RELEASE_BODY)]);

    const edited = await release.removeClosingWords(host, 8514);

    expect(edited.map((item) => item.number)).toEqual([8514]);
  });

  test("passes when this run wrote no release pull request", async () => {
    const { host } = hostOf([]);

    expect(await release.removeClosingWords(host, undefined)).toEqual([]);
  });
});
