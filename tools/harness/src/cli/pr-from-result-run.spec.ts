import { expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { requireFromResultFlag } from "./pr-from-result-flag.js";
import {
  BASE,
  BRANCH,
  COMMIT,
  committed,
  DIGEST,
  fail,
  harness,
  ok,
  OTHER_DIGEST,
  pushed,
  PR_JSON,
  PR_LIST,
  PR_URL,
  RECORD,
  REMOVE,
  ISSUE_JSON,
  RELAY,
  SANDBOX_RUN,
  TICKET_BODY,
  TICKET_URL,
  TITLE,
  unpacked,
  UNPACK,
} from "./pr-from-result-support.js";

const fakes = vi.hoisted(() => ({
  JudgeError: class FakeJudgeError extends Error {},
}));

vi.mock("../judge/index.js", () => ({
  ACTIVATION: "activation",
  APP_FLAG_RULE: "judge-app-flag-refusals",
  JudgeError: fakes.JudgeError,
  KORE_CLI: "tools/kore/dist/src/cli/cli.js",
  NONE: "none",
  UPSTREAM_RULE: "judge-upstream-gate",
  PATTERNS: [
    "no-behaviour-change",
    "feature-flagged",
    "dark-launched",
    "branch-by-abstraction",
    "expand-contract",
  ],
}));

vi.mock("../ledger/index.js", () => ({}));

vi.mock("../flow/index.js", () => ({}));

vi.mock("./judge-self-change.js", () => ({}));

vi.mock("./judge-evidence.js", () => ({}));

vi.mock("./judge-modes.js", () => ({}));

vi.mock("./judge-target.js", () => ({}));

vi.mock("./pr-from-result-flag.js", () => ({
  requireFromResultFlag: vi.fn(async () => undefined),
}));

const FAKE_SECRET = ["ghp", "_", "a".repeat(36)].join("");
const SECRET_FINDING = '{"DetectorName":"Github"}\n';

it("refuses to run while the flag pr-from-result is off, before it reads the result or GitHub", async () => {
  vi.mocked(requireFromResultFlag).mockRejectedValueOnce(
    new JudgeError(
      "The flag pr-from-result is off, so nothing was read or changed; run harness flag progress to see the flags.",
    ),
  );
  const h = harness();
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    "The flag pr-from-result is off, so nothing was read or changed; run harness flag progress to see the flags.\n",
  );
  expect(h.runner.run).not.toHaveBeenCalled();
});

it("refuses a missing --sandbox-run before it reads the result or GitHub", async () => {
  const h = harness({ noSandboxRun: true });
  expect(await h.run()).toBe(1);
  expect(h.err()).toMatch(
    /^The option --sandbox-run is missing, so nothing was read or changed; .*\.\n$/u,
  );
  expect(h.runner.run).not.toHaveBeenCalled();
});

it("refuses a --sandbox-run name that is not lower-case letters, digits and hyphens", async () => {
  const h = harness({ sandboxRun: "Run_7261" });
  expect(await h.run()).toBe(1);
  expect(h.err()).toMatch(
    /^The --sandbox-run value "Run_7261" is not a sandbox run name, so nothing was read or changed; .*\.\n$/u,
  );
  expect(h.runner.run).not.toHaveBeenCalled();
});

it("names the sandbox run in the body of the pull request", async () => {
  const h = harness({ digest: DIGEST });
  expect(await h.run()).toBe(0);
  const body = h.port.openRun.mock.calls[0]?.[0].options.body as string;
  expect(body).toContain(`Sandbox run: ${SANDBOX_RUN}`);
});

it("refuses a base that is not a commit of origin/main, before any worktree is added", async () => {
  const h = harness({
    replies: { [`git merge-base --is-ancestor ${BASE} origin/main`]: fail("") },
  });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    `The base ${BASE} is not a commit of origin/main, so nothing was unpacked; set base in the result to a commit of origin/main, then rerun.\n`,
  );
  expect(unpacked(h.runner.keys)).toBe(false);
});

it("prints the open pull request of the branch and changes nothing", async () => {
  const h = harness({ replies: { [PR_LIST]: ok(PR_JSON) } });
  expect(await h.run()).toBe(0);
  expect(h.out()).toBe(
    `The branch ${BRANCH} has an open pull request: ${PR_URL}. Nothing was changed.\n`,
  );
  expect(unpacked(h.runner.keys)).toBe(false);
  expect(committed(h.runner.keys)).toBe(false);
  expect(h.port.openRun).not.toHaveBeenCalled();
});

it("refuses a result whose digest is not the sum of its files, before anything is unpacked", async () => {
  const h = harness({ digestField: OTHER_DIGEST });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    "The result's digest does not match its files, so nothing was unpacked; recompute the digest from the files, then rerun.\n",
  );
  expect(unpacked(h.runner.keys)).toBe(false);
});

it("refuses a changed file that the section Files of the ticket does not name, before anything is unpacked, committed or pushed", async () => {
  const h = harness({ paths: [RELAY, "docs/other.md"] });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    "The changed file docs/other.md is not named by the section Files of the ticket, so nothing was unpacked; name it in the section Files or remove it from the result, then rerun.\n",
  );
  expect(unpacked(h.runner.keys)).toBe(false);
  expect(committed(h.runner.keys)).toBe(false);
  expect(pushed(h.runner.keys)).toBe(false);
});

it("a result cannot turn off review-at-open", async () => {
  const overlay = "infra/environments/local/environment.yaml";
  const h = harness({
    paths: [RELAY, overlay],
    replies: {
      [ISSUE_JSON]: ok(
        JSON.stringify({
          title: TITLE,
          url: TICKET_URL,
          body: `## Files\n\n- \`${RELAY}\`\n- \`${overlay}\`\n`,
        }),
      ),
    },
  });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    "The section Files of the ticket names `infra/environments/local/environment.yaml`, which a fixed rule refuses, so nothing was unpacked; remove that entry from the section Files on GitHub, then rerun.\n",
  );
  expect(unpacked(h.runner.keys)).toBe(false);
});

it.each(["none", "expand-contract"])(
  "refuses a ticket whose Safety pattern is %s before anything is unpacked, committed or pushed",
  async (pattern) => {
    const body = TICKET_BODY.replace("dark-launched", pattern);
    const h = harness({
      replies: {
        [ISSUE_JSON]: ok(
          JSON.stringify({ title: TITLE, url: TICKET_URL, body }),
        ),
      },
    });
    expect(await h.run()).toBe(1);
    expect(h.err()).toBe(
      "The ticket's Safety pattern is " +
        `${pattern}, so harness pr from-result refuses it before anything is unpacked, committed or pushed; ` +
        "open that pull request by hand with `harness pr open`.\n",
    );
    expect(unpacked(h.runner.keys)).toBe(false);
    expect(committed(h.runner.keys)).toBe(false);
    expect(pushed(h.runner.keys)).toBe(false);
    expect(h.port.openRun).not.toHaveBeenCalled();
  },
);

it("refuses a fake secret found in the diff, and leaves no branch, no commit and no push", async () => {
  const h = harness({
    replies: { trufflehog: ok(SECRET_FINDING) },
  });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    "The secret scan of the diff found a secret, so nothing was committed and no branch was made.\n",
  );
  expect(committed(h.runner.keys)).toBe(false);
  expect(pushed(h.runner.keys)).toBe(false);
  expect(h.runner.keys).not.toContain(`git switch -c ${BRANCH}`);
  expect(h.port.openRun).not.toHaveBeenCalled();
});

it("refuses a written file that holds a fake secret form, before anything is unpacked", async () => {
  const h = harness({ contents: { [RELAY]: `key = ${FAKE_SECRET}\n` } });
  expect(await h.run()).toBe(1);
  expect(h.err()).toMatch(
    /^Changed file number \d+ of the result holds a secret form in its path or its content, so nothing was unpacked; .*\.\n$/u,
  );
  expect(unpacked(h.runner.keys)).toBe(false);
  expect(committed(h.runner.keys)).toBe(false);
});

it("removes the worktree that holds the fake secret, and its record", async () => {
  const h = harness({
    replies: { trufflehog: ok(SECRET_FINDING) },
    records: { [RECORD]: DIGEST },
  });
  expect(await h.run()).toBe(1);
  expect(h.runner.keys).toContain(REMOVE);
  expect(await h.fs.exists(RECORD)).toBe(false);
});

it("unpacks and scans the diff, and stops before any commit when no digest is given", async () => {
  const h = harness();
  expect(await h.run()).toBe(0);
  expect(unpacked(h.runner.keys)).toBe(true);
  expect(h.runner.keys.some((key) => key.startsWith("trufflehog "))).toBe(true);
  expect(committed(h.runner.keys)).toBe(false);
  expect(pushed(h.runner.keys)).toBe(false);
});

it("commits with the commit hooks off, pushes the branch and opens the pull request from facts", async () => {
  const h = harness({ digest: DIGEST });
  expect(await h.run()).toBe(0);
  expect(h.runner.envs.get(COMMIT)?.["GIT_CONFIG_VALUE_0"]).toBe("/dev/null");
  expect(h.runner.keys.some((key) => key.includes("--no-verify"))).toBe(false);
  expect(pushed(h.runner.keys)).toBe(true);
  expect(h.out()).toBe(`${PR_URL}\n`);
  const body = h.port.openRun.mock.calls[0]?.[0].options.body as string;
  expect(h.port.openRun.mock.calls[0]?.[0].options.title).toBe(TITLE);
  expect(body).toContain(`Ticket: [${TITLE}](${TICKET_URL})`);
  expect(body).toContain("written by Claude Code in an agent sandbox");
  expect(body).toContain(`Digest: ${DIGEST}`);
  expect(body).toContain(
    "The lead runs the evidence after the lead reads the diff.",
  );
  expect(body).toContain(`- \`${RELAY}\``);
});

it("refuses a --digest that is not the result's digest, before the commit", async () => {
  const h = harness({ digest: OTHER_DIGEST });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    `The --digest ${OTHER_DIGEST} does not match the result's digest ${DIGEST}, so nothing was installed or committed; pass the digest that the unpack step printed.\n`,
  );
  expect(committed(h.runner.keys)).toBe(false);
});

it("gives pr open the Safety pattern of the ticket, and no pattern override", async () => {
  const h = harness({ digest: DIGEST });
  expect(await h.run()).toBe(0);
  const options = h.port.openRun.mock.calls[0]?.[0].options as Record<
    string,
    unknown
  >;
  expect(options["pattern"]).toBe("dark-launched");
  expect(Object.keys(options).sort()).toEqual([
    "body",
    "issue",
    "pattern",
    "title",
  ]);
});

it("says where to check when harness pr open left no pull request", async () => {
  const h = harness({ digest: DIGEST, replies: { [PR_LIST]: ok("[]") } });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    `harness pr open left no open pull request for ${BRANCH}, so check gh pr list --head ${BRANCH}, then rerun harness pr from-result with the same arguments.\n`,
  );
});

it("says the branch is pushed when harness pr open refuses, and how to rerun", async () => {
  const h = harness({ digest: DIGEST });
  h.port.openRun.mockResolvedValueOnce(1);
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    `harness pr open refused the pull request, so none was opened and the branch ${BRANCH} stays pushed; fix the reason shown above, then rerun harness pr from-result with the same arguments.\n`,
  );
});

it("refuses when the kore unpack fails, and removes the record it left", async () => {
  const h = harness({
    records: { [RECORD]: DIGEST },
    replies: { [UNPACK]: fail("the secret scan did not run\n") },
  });
  expect(await h.run()).toBe(1);
  expect(h.err()).toBe(
    'kore ticket-result unpack failed with "the secret scan did not run", so nothing was unpacked; fix the reason, then rerun.\n',
  );
  expect(await h.fs.exists(RECORD)).toBe(false);
});

it("refuses a section Files that names a folder above the allowed roots, before anything is unpacked", async () => {
  const h = harness({
    replies: {
      [ISSUE_JSON]: ok(
        JSON.stringify({
          title: TITLE,
          url: TICKET_URL,
          body: "## Files\n\n- `apps/web/`\n",
        }),
      ),
    },
  });
  expect(await h.run()).toBe(1);
  expect(h.err()).toContain("apps/web/");
  expect(unpacked(h.runner.keys)).toBe(false);
});

it("reads the ticket once, so its title, body and pattern come from the same moment", async () => {
  const h = harness({ digest: DIGEST });
  expect(await h.run()).toBe(0);
  expect(h.runner.keys.filter((key) => key === ISSUE_JSON)).toHaveLength(1);
});
