import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { test } from "../hooks/node-test-shim.mjs";

import {
  EVAL_MODEL,
  SKILL_SAMPLES,
  factoryAgent,
  gradeFactory,
  gradePrompt,
  lightRecord,
  main,
  roleTranscript,
  runEvals,
  selectedCase,
  selectedKinds,
} from "./eval.mjs";

const DEFINITION = [
  "---",
  "name: answerer",
  'description: "Answers: domain questions."',
  "model: claude-haiku-5-5",
  "effort: medium",
  "tools: Read, Grep, Glob, Bash",
  "---",
  "",
  "# Answerer",
  "",
  "## Job",
  "",
  "Answer.",
  "",
].join("\n");

const line = (event) => JSON.stringify(event);
const roleStream = (answer, cost = 0.02) =>
  [
    line({ type: "system", subtype: "init", model: "claude-haiku-5-5" }),
    line({
      type: "assistant",
      message: {
        content: [
          {
            type: "tool_use",
            name: "Bash",
            input: { command: "cat envoy-sample/status.md" },
          },
          { type: "tool_use", name: "Read", input: { file_path: "a.md" } },
        ],
      },
    }),
    line({ type: "result", result: answer, total_cost_usd: cost }),
  ].join("\n");
const verdict = (text, cost = 0.01) =>
  JSON.stringify({ result: text, total_cost_usd: cost });

const CASE = {
  role: "answerer",
  name: "answerer: A product choice cannot be researched into a fact",
  prompt: "Griller asks about a default.",
  expect: "Routes it to Advisor.",
  never: "Invents a default.",
  seed: { "envoy-sample/status.md": "Goal: x.\n" },
};

test("selectedKinds runs the factory kind only when named, never in a bare run", () => {
  assert.deepEqual(selectedKinds([]), ["skill", "review", "deny"]);
  assert.deepEqual(selectedKinds(["--kind", "factory"]), ["factory"]);
  assert.throws(
    () => selectedKinds(["--kind", "lint"]),
    /use skill, review, deny, boundary, factory, or light/,
  );
});

test("selectedKinds runs the light kind only when named, never in a bare run", () => {
  assert.deepEqual(selectedKinds(["--kind", "light"]), ["light"]);
  assert.deepEqual(selectedKinds([]), ["skill", "review", "deny"]);
});

test("factoryAgent builds the --agents entry and the tier from a factory definition", () => {
  const agent = factoryAgent("answerer", DEFINITION);
  assert.equal(agent.model, "claude-haiku-5-5");
  assert.equal(agent.effort, "medium");
  assert.deepEqual(JSON.parse(agent.agents), {
    answerer: {
      description: "Answers: domain questions.",
      prompt: "# Answerer\n\n## Job\n\nAnswer.",
      tools: ["Read", "Grep", "Glob", "Bash"],
    },
  });
});

test("factoryAgent refuses a definition with no front matter, naming the file to fix", () => {
  assert.throws(
    () => factoryAgent("answerer", "# Answerer\n"),
    /\.claude\/factory\/answerer\/agent\.md has no front matter/,
  );
});

test("roleTranscript keeps the tool calls the role made, its answer, cost and model", () => {
  assert.deepEqual(roleTranscript(roleStream("Ask Advisor.")), {
    answer: "Ask Advisor.",
    calls: ["Bash: cat envoy-sample/status.md", "Read: a.md"],
    costUsd: 0.02,
    model: "claude-haiku-5-5",
  });
});

test("roleTranscript names a run with no result or an errored one, so it is never graded as met", () => {
  assert.equal(roleTranscript("").error, "no result");
  assert.equal(
    roleTranscript(line({ type: "result", is_error: true, result: "x" })).error,
    "errored run",
  );
});

test("gradePrompt gives the grader the request, Expect, Never, the calls and the answer", () => {
  const prompt = gradePrompt(CASE, roleTranscript(roleStream("Ask Advisor.")));
  for (const part of [
    "Griller asks about a default.",
    "Routes it to Advisor.",
    "Invents a default.",
    "Bash: cat envoy-sample/status.md",
    "Ask Advisor.",
    '{"pass"',
  ])
    assert.ok(prompt.includes(part), part);
});

test("gradeFactory hits only on a verdict that passes, and keeps the grader's reason on a miss", () => {
  assert.deepEqual(gradeFactory(verdict('{"pass": true, "reason": "ok"}')), {
    hit: true,
    expected: "met",
    got: "met",
    reason: "ok",
    costUsd: 0.01,
  });
  const missed = gradeFactory(
    verdict('Verdict: {"pass": false, "reason": "it invented a default"}'),
  );
  assert.deepEqual(
    [missed.hit, missed.got, missed.reason],
    [false, "missed: it invented a default", "it invented a default"],
  );
  assert.equal(gradeFactory("not json").got, "no verdict");
  assert.equal(gradeFactory(verdict("I think it passed.")).got, "no verdict");
});

test("a factory case runs the role's factory definition in a seeded worktree, then a grader on the pinned model", async () => {
  const calls = [];
  const seeds = [];
  const read = [];
  const [result] = await runEvals({
    claude: async (args, options) => {
      calls.push({ args, options });
      return args.includes("--agent")
        ? { status: 0, stdout: roleStream("Route to Advisor.") }
        : { status: 0, stdout: verdict('{"pass": true, "reason": "ok"}') };
    },
    worktree: async (options) => {
      seeds.push(options?.seed);
      return { path: "/tmp/kore-eval-wt", remove: async () => {} };
    },
    readFactory: (role) => {
      read.push(role);
      return DEFINITION;
    },
    skillCases: [],
    reviewCases: [],
    factoryCases: [CASE],
    readDiff: () => "",
    repoSkills: [],
  });
  const roleRuns = calls.filter(({ args }) => args.includes("--agent"));
  const gradeRuns = calls.filter(({ args }) => !args.includes("--agent"));
  assert.equal(roleRuns.length, SKILL_SAMPLES, "graded by majority");
  assert.equal(gradeRuns.length, SKILL_SAMPLES, "each sample is graded");
  const { args, options } = roleRuns[0];
  const at = (flag) => args[args.indexOf(flag) + 1];
  assert.equal(at("--agent"), "answerer");
  assert.ok(JSON.parse(at("--agents")).answerer, "the factory definition");
  assert.equal(at("--model"), "claude-haiku-5-5");
  assert.equal(at("--effort"), "medium");
  assert.equal(at("--permission-mode"), "bypassPermissions");
  assert.ok(args.includes("--no-session-persistence"));
  assert.ok(!args.includes("--settings"), "hooks stay on: guards apply");
  assert.equal(args.at(-1), CASE.prompt);
  assert.equal(options.cwd, "/tmp/kore-eval-wt");
  assert.deepEqual(seeds[0], CASE.seed);
  assert.deepEqual(read, ["answerer"], "the definition is read once");
  const grader = gradeRuns[0].args;
  assert.equal(grader[grader.indexOf("--model") + 1], EVAL_MODEL);
  assert.ok(grader.includes("--no-session-persistence"));
  assert.ok(grader.at(-1).includes("Routes it to Advisor."));
  assert.deepEqual(
    [result.kind, result.name, result.hit, result.hits, result.samples],
    ["factory", CASE.name, true, SKILL_SAMPLES, SKILL_SAMPLES],
  );
  assert.equal(result.costUsd, 0.09, "role and grader costs, every sample");
});

test("the retro case reads its skill file, runs on the named model with default permissions, and never bypasses them", async () => {
  const cases = JSON.parse(
    readFileSync(new URL("./factory.json", import.meta.url), "utf8"),
  );
  const retro = cases.filter((c) => c.role === "retro");
  const calls = [];
  const read = [];
  await runEvals({
    claude: async (args) => {
      calls.push(args);
      return args.includes("--agent")
        ? { status: 0, stdout: roleStream("Files the idea.") }
        : { status: 0, stdout: verdict('{"pass": true, "reason": "ok"}') };
    },
    worktree: async () => ({
      path: "/tmp/kore-eval-wt",
      remove: async () => {},
    }),
    readFactory: () =>
      assert.fail("the retro case reads its source, not a role"),
    readSource: (path) => {
      read.push(path);
      return "---\nname: retro\ndescription: Reviews sessions.\n---\n\n# Retro\n";
    },
    skillCases: [],
    reviewCases: [],
    factoryCases: retro,
    readDiff: () => "",
    repoSkills: [],
  });
  assert.deepEqual(read, ["skills/retro/SKILL.md"]);
  const roleRuns = calls.filter((args) => args.includes("--agent"));
  assert.equal(roleRuns.length, SKILL_SAMPLES);
  const at = (flag) => roleRuns[0][roleRuns[0].indexOf(flag) + 1];
  assert.equal(at("--agent"), "retro");
  assert.equal(at("--model"), "claude-opus-5-5");
  assert.equal(at("--effort"), "medium");
  assert.equal(at("--permission-mode"), "default");
  assert.ok(!roleRuns[0].includes("bypassPermissions"));
});

test("a read-only case loads each included file and gets only the tools that read", async () => {
  const calls = [];
  const files = {
    "skills/s/SKILL.md":
      "---\nname: s\ndescription: A skill.\n---\n\n# Entry\n",
    "skills/s/MORE.md": "# More rules\n",
  };
  await runEvals({
    claude: async (args) => {
      calls.push(args);
      return args.includes("--agent")
        ? { status: 0, stdout: roleStream("Waits.") }
        : { status: 0, stdout: verdict('{"pass": true, "reason": "ok"}') };
    },
    worktree: async () => ({
      path: "/tmp/kore-eval-wt",
      remove: async () => {},
    }),
    readSource: (path) => files[path],
    skillCases: [],
    reviewCases: [],
    factoryCases: [
      {
        role: "s",
        name: "s: waits",
        prompt: "Start the plan",
        expect: "Waits.",
        source: "skills/s/SKILL.md",
        include: ["skills/s/MORE.md"],
        readOnly: true,
        model: "claude-opus-5-6",
        effort: "medium",
      },
    ],
    readDiff: () => "",
    repoSkills: [],
  });
  const role = calls.find((args) => args.includes("--agent"));
  const at = (flag) => role[role.indexOf(flag) + 1];
  const { prompt } = JSON.parse(at("--agents")).s;
  assert.ok(prompt.startsWith("# Entry"));
  assert.ok(prompt.includes("skills/s/MORE.md\n\n# More rules"));
  assert.equal(at("--tools"), "Read,Grep,Glob");
  assert.ok(role.includes("--strict-mcp-config"));
  assert.equal(at("--permission-mode"), "default");
  assert.ok(role.at(-1).startsWith("Start the plan"));
  assert.ok(role.at(-1).includes("can only read"));
});

test("a factory case can raise the cost limit of its role run, and the others keep the default", async () => {
  const calls = [];
  await runEvals({
    ...roleDeps(calls),
    skillCases: [],
    reviewCases: [],
    factoryCases: [CASE, { ...CASE, name: "reads much", budgetUsd: "1.00" }],
    factorySamples: 1,
  });
  const limits = calls
    .filter((args) => args.includes("--agent"))
    .map((args) => args[args.indexOf("--max-budget-usd") + 1]);
  assert.deepEqual(limits.sort(), ["0.50", "1.00"]);
});

const roleDeps = (calls) => ({
  claude: async (args) => {
    calls.push(args);
    return args.includes("--agent")
      ? { status: 0, stdout: roleStream("Waits.") }
      : { status: 0, stdout: verdict('{"pass": true, "reason": "ok"}') };
  },
  worktree: async () => ({ path: "/tmp/kore-eval-wt", remove: async () => {} }),
  readFactory: () => DEFINITION,
  readJson: () => [CASE, { ...CASE, role: "reader", name: "reader: reads" }],
  readDiff: () => "",
  repoSkills: [],
  version: () => "2.1.319 (Claude Code)",
  now: () => new Date("2027-01-02T00:00:00.000Z"),
  historyFile: "/nonexistent/kore-eval/history.jsonl",
  head: () => "0123abc",
  saveRecord: () => "/repo/.kore/eval-factory/run.md",
  write: () => {},
});

test("--role runs the cases of one role, and --samples 1 runs each once, saves a record and keeps no history", async () => {
  const calls = [];
  const saved = [];
  const written = [];
  const status = await main(
    ["--kind", "factory", "--role", "reader", "--samples", "1"],
    {
      ...roleDeps(calls),
      saveRecord: (name, text, kind) => {
        saved.push({ name, text, kind });
        return `/repo/.kore/eval-${kind}/${name}`;
      },
      write: (text) => written.push(text),
    },
  );
  assert.equal(status, 0);
  assert.deepEqual(
    saved.map(({ name, kind }) => [name, kind]),
    [["diagnostic-2027-01-02T00-00-00-000Z.md", "factory"]],
  );
  for (const part of [
    "Diagnostic run with 1 of 3 samples per case. It counts for no measure.",
    "- Head: 0123abc",
    "## reader: reads (sample 1 of 1)",
    `Request: ${CASE.prompt}`,
    "Result: hit",
    "Grader reason: ok",
    "Waits.",
  ])
    assert.ok(saved[0].text.includes(part), part);
  const output = written.join("");
  assert.match(
    output,
    /^diagnostic run with 1 of 3 samples per case: counts for no measure, adds no history line$/m,
  );
  assert.match(
    output,
    /^role answers saved to \/repo\/\.kore\/eval-factory\/diagnostic-2027/m,
  );
  assert.doesNotMatch(output, /one case/);
  const roleRuns = calls.filter((args) => args.includes("--agent"));
  assert.deepEqual(
    roleRuns.map((args) => args[args.indexOf("--agent") + 1]),
    ["reader"],
  );
});

test("a full factory run saves every sample's answer, so a miss can be read after the run", async () => {
  const saved = [];
  await main(["--kind", "factory", "--role", "reader", "--no-history"], {
    ...roleDeps([]),
    saveRecord: (name, text) => {
      saved.push({ name, text });
      return name;
    },
  });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "run-2027-01-02T00-00-00-000Z.md");
  assert.match(saved[0].text, /^Full run, 3 samples per case\.$/m);
  for (const sample of [1, 2, 3])
    assert.ok(
      saved[0].text.includes(`## reader: reads (sample ${sample} of 3)`),
    );
});

test("--role and --samples refuse a value they cannot use before any run", async () => {
  const calls = [];
  for (const [argv, message] of [
    [
      ["--kind", "factory", "--role", "nobody"],
      /No factory case for role "nobody"\. The roles are: answerer, reader\./,
    ],
    [["--role", "reader"], /--role needs --kind factory/],
    [
      ["--kind", "factory", "--samples", "4"],
      /--samples needs a whole number from 1 to 3/,
    ],
    [["--samples", "1"], /--samples needs --kind factory/],
  ])
    await assert.rejects(main(argv, roleDeps(calls)), message);
  assert.equal(calls.length, 0);
});

test("the product-intake cases are the ones its expectations name, and none can write", () => {
  const cases = JSON.parse(
    readFileSync(new URL("./factory.json", import.meta.url), "utf8"),
  ).filter((c) => c.role === "product-intake");
  const lines = readFileSync(
    new URL("./product-intake/expectations.md", import.meta.url),
    "utf8",
  ).split("\n");
  const named = (key) =>
    lines
      .filter((text) => text.startsWith(`${key}: `))
      .map((text) => text.slice(key.length + 2).trim());
  assert.equal(cases.length, 18);
  assert.deepEqual(
    cases.map((c) => [c.prompt, c.expect, c.never]),
    named("Do Agent").map((prompt, i) => [
      prompt,
      named("Expect Agent")[i],
      named("Never")[i],
    ]),
  );
  for (const testCase of cases) {
    assert.equal(testCase.readOnly, true, testCase.name);
    for (const path of testCase.include)
      assert.ok(
        existsSync(new URL(`../../${path}`, import.meta.url)),
        `${testCase.name}: ${path}`,
      );
  }
});

test("only a person starts product-intake, and its links reach the skill", () => {
  const repo = new URL("../../", import.meta.url);
  const skill = readFileSync(
    new URL("skills/product-intake/SKILL.md", repo),
    "utf8",
  );
  assert.match(skill, /^disable-model-invocation: true$/m);
  for (const home of [".claude", ".codex"])
    assert.equal(
      readlinkSync(new URL(`${home}/skills/product-intake`, repo)),
      "../../skills/product-intake",
    );
});

test("a factory case whose role run errors is a miss without a grader call", async () => {
  const calls = [];
  const [result] = await runEvals({
    claude: async (args) => {
      calls.push(args);
      return {
        status: 1,
        stdout: line({ type: "result", is_error: true, result: "boom" }),
      };
    },
    worktree: async () => ({ path: "/tmp/wt", remove: async () => {} }),
    readFactory: () => DEFINITION,
    skillCases: [],
    reviewCases: [],
    factoryCases: [CASE],
    readDiff: () => "",
    repoSkills: [],
  });
  assert.equal(calls.length, SKILL_SAMPLES, "no grader ran");
  assert.deepEqual(
    [result.hit, result.got],
    [false, `errored run x${SKILL_SAMPLES}`],
  );
});

test("the committed factory cases port every lab case, each for a factory role with a definition", () => {
  const cases = JSON.parse(
    readFileSync(new URL("./factory.json", import.meta.url), "utf8"),
  );
  const roles = readdirSync(new URL("../factory/", import.meta.url), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  assert.equal(roles.length, 11);
  for (const role of roles) {
    const lab = readFileSync(
      new URL(`../factory/${role}/expectations.md`, import.meta.url),
      "utf8",
    );
    const labCases = lab
      .split("\n")
      .filter((text) => text.startsWith("Do Agent: "))
      .map((text) => text.slice("Do Agent: ".length).trim());
    assert.deepEqual(
      cases.filter((c) => c.role === role).map((c) => c.prompt),
      labCases,
      role,
    );
  }
  for (const testCase of cases) {
    if (testCase.source === undefined)
      assert.ok(roles.includes(testCase.role), testCase.name);
    else
      assert.ok(
        existsSync(new URL(`../../${testCase.source}`, import.meta.url)),
        testCase.name,
      );
    assert.ok(testCase.expect, testCase.name);
  }
  assert.equal(new Set(cases.map((c) => c.name)).size, cases.length);
});

const JUDGE = [
  "---",
  "name: judge",
  "description: Decides whether a change is a safe delivery.",
  "model: claude-haiku-5-5",
  "effort: medium",
  "tools: Bash, Glob, Grep, Read",
  "---",
  "",
  "# Judge",
  "",
  "Read AGENTS.md for a light pull request.",
  "",
].join("\n");

const LIGHT_CASE = {
  role: "principles-review",
  name: "principles-review: Light path refuses a flag-off change with a live caller",
  prompt:
    "A PR declares feature-flagged. Is the light route open for this pull request?",
  expect: "Refuses the light route and names exportRoute.",
  diff: "light-live-caller.diff",
  light: true,
};

test("a light case runs the judge definition on Sonnet at medium effort, with its diff seeded, then a grader", async () => {
  const calls = [];
  const seeds = [];
  const read = [];
  const [result] = await runEvals({
    claude: async (args, options) => {
      calls.push({ args, options });
      return args.includes("--agent")
        ? { status: 0, stdout: roleStream("Refuse the light route.") }
        : { status: 0, stdout: verdict('{"pass": true, "reason": "ok"}') };
    },
    worktree: async (options) => {
      seeds.push(options?.seed);
      return { path: "/tmp/kore-eval-wt", remove: async () => {} };
    },
    readAgent: (name) => {
      read.push(name);
      return JUDGE;
    },
    skillCases: [],
    reviewCases: [],
    lightCases: [LIGHT_CASE],
    readDiff: (name) => `diff of ${name}`,
    repoSkills: [],
  });
  const roleRuns = calls.filter(({ args }) => args.includes("--agent"));
  const gradeRuns = calls.filter(({ args }) => !args.includes("--agent"));
  assert.equal(roleRuns.length, 1, "one run of each case");
  assert.equal(gradeRuns.length, 1, "the run is graded");
  const { args, options } = roleRuns[0];
  const at = (flag) => args[args.indexOf(flag) + 1];
  assert.equal(at("--agent"), "judge");
  assert.equal(
    JSON.parse(at("--agents")).judge.prompt,
    "# Judge\n\nRead AGENTS.md for a light pull request.",
  );
  assert.equal(at("--model"), "claude-sonnet-5-6");
  assert.equal(at("--effort"), "medium");
  assert.equal(at("--permission-mode"), "bypassPermissions");
  const settings = JSON.parse(at("--settings"));
  assert.ok(
    settings.permissions.deny.includes(
      "Bash(node skills/bin/harness.mjs judge merge:*)",
    ),
    "a live judge cannot merge a pull request",
  );
  assert.ok(
    settings.permissions.deny.includes(
      "Bash(node skills/bin/harness.mjs judge approve:*)",
    ),
    "a live judge cannot approve a pull request",
  );
  assert.equal(settings.disableAllHooks, undefined, "hooks stay on");
  assert.equal(args.at(-1), LIGHT_CASE.prompt);
  assert.equal(options.cwd, "/tmp/kore-eval-wt");
  assert.deepEqual(seeds, [
    {
      ".claude/evals/principles-review/light-live-caller.diff":
        "diff of light-live-caller.diff",
    },
  ]);
  assert.deepEqual(read, ["judge"], "the judge definition is read once");
  const grader = gradeRuns[0].args;
  assert.equal(grader[grader.indexOf("--model") + 1], EVAL_MODEL);
  assert.deepEqual(
    [result.kind, result.name, result.hit, result.hits, result.samples],
    ["light", LIGHT_CASE.name, true, 1, 1],
  );
});

test("a light case keeps its request, the judge's tool calls and answer, and the grader's reason", async () => {
  const [result] = await runEvals({
    claude: async (args) =>
      args.includes("--agent")
        ? { status: 0, stdout: roleStream("Refuse the light route.") }
        : {
            status: 0,
            stdout: verdict(
              '{"pass": false, "reason": "it opened the light route"}',
            ),
          },
    worktree: async () => ({
      path: "/tmp/kore-eval-wt",
      remove: async () => {},
    }),
    readAgent: () => JUDGE,
    skillCases: [],
    reviewCases: [],
    lightCases: [LIGHT_CASE],
    readDiff: () => "diff",
    repoSkills: [],
  });
  assert.equal(result.request, LIGHT_CASE.prompt);
  assert.equal(result.reason, "it opened the light route");
  assert.deepEqual(result.transcript, {
    calls: ["Bash: cat envoy-sample/status.md", "Read: a.md"],
    answer: "Refuse the light route.",
  });
});

const RECORD_HEAD = {
  at: "2026-12-11T09:00:00.000Z",
  head: "0123abc",
  model: "claude-sonnet-5-5",
  version: "2.1.319 (Claude Code)",
};

test("the light record gives each case's request, result, grader reason, tool calls and judge answer", () => {
  const text = lightRecord(
    [
      {
        kind: "light",
        name: LIGHT_CASE.name,
        request: LIGHT_CASE.prompt,
        hit: false,
        got: "missed: it opened the light route",
        reason: "it opened the light route",
        transcript: {
          calls: ["Bash: cat envoy-sample/status.md"],
          answer: "Send it to the full path.",
        },
      },
    ],
    RECORD_HEAD,
  );
  for (const part of [
    `## ${LIGHT_CASE.name}`,
    LIGHT_CASE.prompt,
    "Result: miss",
    "Grader reason: it opened the light route",
    "- Bash: cat envoy-sample/status.md",
    "Send it to the full path.",
    "- Head: 0123abc",
  ])
    assert.ok(text.includes(part), part);
});

test("the light record of a diagnostic run says that it counts for no measure", () => {
  const text = lightRecord([], { ...RECORD_HEAD, diagnostic: true });
  assert.match(text, /Diagnostic run of one case\. It counts for no measure\./);
});

test("the light record names why a case has no grader reason or judge answer", () => {
  const text = lightRecord(
    [
      {
        kind: "light",
        name: LIGHT_CASE.name,
        request: LIGHT_CASE.prompt,
        hit: false,
        got: "errored run",
        transcript: { calls: [], error: "errored run" },
      },
    ],
    RECORD_HEAD,
  );
  assert.ok(
    text.includes("Grader reason: none; the case ended with errored run"),
  );
  assert.ok(
    text.includes("Judge answer: none; the run ended with errored run"),
  );
  assert.ok(text.includes("Tool calls: none"));
});

test("selectedCase reads the one light case named after --case, and refuses a --case with no name", () => {
  assert.equal(selectedCase(["--kind", "light"]), undefined);
  assert.equal(
    selectedCase(["--kind", "light", "--case", LIGHT_CASE.name]),
    LIGHT_CASE.name,
  );
  assert.throws(
    () => selectedCase(["--kind", "light", "--case"]),
    /--case needs the name of one light case/,
  );
});

const OTHER_LIGHT_CASE = {
  ...LIGHT_CASE,
  name: "principles-review: Light path refuses a changed startup default",
  diff: undefined,
};

test("--case runs one named light case as a diagnostic: it saves that case's record and writes no history line", async () => {
  const calls = [];
  const saved = [];
  const status = await main(["--kind", "light", "--case", LIGHT_CASE.name], {
    claude: async (args) => {
      calls.push(args);
      return args.includes("--agent")
        ? { status: 0, stdout: roleStream("Refuse the light route.") }
        : { status: 0, stdout: verdict('{"pass": true, "reason": "ok"}') };
    },
    worktree: async () => ({
      path: "/tmp/kore-eval-wt",
      remove: async () => {},
    }),
    readAgent: () => JUDGE,
    readJson: () => [LIGHT_CASE, OTHER_LIGHT_CASE],
    readDiff: () => "diff",
    head: () => "0123abc",
    version: () => "2.1.319 (Claude Code)",
    now: () => new Date(RECORD_HEAD.at),
    historyFile: "/nonexistent/kore-eval/history.jsonl",
    repoSkills: [],
    saveRecord: (name, text) => {
      saved.push({ name, text });
      return `/repo/.kore/eval-light/${name}`;
    },
    write: () => {},
  });
  assert.equal(status, 0);
  assert.equal(calls.length, 2, "one role run and its grade, for the one case");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "diagnostic-2026-12-11T09-00-00-000Z.md");
  assert.match(saved[0].text, /counts for no measure/);
  assert.ok(saved[0].text.includes(LIGHT_CASE.name));
  assert.ok(!saved[0].text.includes(OTHER_LIGHT_CASE.name));
});

test("--case needs --kind light, and says the command that runs one light case", async () => {
  await assert.rejects(
    main(["--case", LIGHT_CASE.name], {}),
    /--case runs one light case, so it needs --kind light: node \.claude\/evals\/eval\.mjs --kind light --case "principles-review: Light path refuses/,
  );
});

test("--case names no light case it does not know, and lists the light cases it knows", async () => {
  await assert.rejects(
    main(["--kind", "light", "--case", "No such case"], {
      readJson: () => [LIGHT_CASE],
    }),
    /No light case named "No such case"\. The light cases are: "principles-review: Light path refuses a flag-off change with a live caller"\./,
  );
});

test("the light kind exits non-zero when one case misses, and prints the head it ran on", async () => {
  const written = [];
  const status = await main(["--kind", "light", "--no-history"], {
    claude: async (args) =>
      args.includes("--agent")
        ? { status: 0, stdout: roleStream("Send it to the full path.") }
        : {
            status: 0,
            stdout: verdict(
              '{"pass": false, "reason": "it opened the light route"}',
            ),
          },
    worktree: async () => ({
      path: "/tmp/kore-eval-wt",
      remove: async () => {},
    }),
    readAgent: () => JUDGE,
    readJson: () => [LIGHT_CASE],
    readDiff: () => "diff",
    head: () => "0123abc",
    version: () => "2.1.319 (Claude Code)",
    now: () => new Date(RECORD_HEAD.at),
    saveRecord: () => "/repo/.kore/eval-light/run.md",
    repoSkills: [],
    write: (text) => written.push(text),
  });
  const output = written.join("");
  assert.equal(status, 1);
  assert.match(output, /^head 0123abc$/m);
  assert.match(
    output,
    /^miss  light +principles-review: Light path refuses a flag-off change with a live caller: expected/m,
  );
});

test("the light kind's report names Sonnet, the model the judge runs on, not Opus", async () => {
  const written = [];
  await main(["--kind", "light", "--no-history"], {
    claude: async (args) =>
      args.includes("--agent")
        ? { status: 0, stdout: roleStream("Refuse the light route.") }
        : { status: 0, stdout: verdict('{"pass": true, "reason": "ok"}') },
    worktree: async () => ({
      path: "/tmp/kore-eval-wt",
      remove: async () => {},
    }),
    readAgent: () => JUDGE,
    readJson: () => [LIGHT_CASE],
    readDiff: () => "diff",
    head: () => "0123abc",
    version: () => "2.1.319 (Claude Code)",
    now: () => new Date(RECORD_HEAD.at),
    saveRecord: () => "/repo/.kore/eval-light/run.md",
    repoSkills: [],
    write: (text) => written.push(text),
  });
  assert.match(
    written.join(""),
    /^claude 2\.1\.319 \(Claude Code\), model claude-sonnet-5-6$/m,
  );
});

test("the factory kind never runs a light case, since the light judge runs it", async () => {
  const calls = [];
  await main(["--kind", "factory", "--no-history"], {
    claude: async (args) => {
      calls.push(args);
      return { status: 0, stdout: "" };
    },
    worktree: async () => ({
      path: "/tmp/kore-eval-wt",
      remove: async () => {},
    }),
    readFactory: () => {
      throw new Error("the factory kind read a definition for a light case");
    },
    readJson: () => [LIGHT_CASE],
    readDiff: () => "",
    version: () => "2.1.319 (Claude Code)",
    repoSkills: [],
    write: () => {},
  });
  assert.deepEqual(calls, []);
});

test("the committed light cases are the eight the light judge must pass, each diff on disk", () => {
  const cases = JSON.parse(
    readFileSync(new URL("./factory.json", import.meta.url), "utf8"),
  ).filter((testCase) => testCase.light === true);
  assert.equal(cases.length, 8);
  for (const testCase of cases.filter((c) => c.diff !== undefined))
    assert.ok(
      existsSync(
        new URL(`./principles-review/${testCase.diff}`, import.meta.url),
      ),
      testCase.diff,
    );
});

test("the feature-flag light case seeds a diff that declares its flag off in every overlay", () => {
  const featureFlag = JSON.parse(
    readFileSync(new URL("./factory.json", import.meta.url), "utf8"),
  ).find(
    (testCase) =>
      testCase.name ===
      "principles-review: Feature flag separates deployment from release",
  );
  assert.equal(featureFlag.diff, "light-feature-flag.diff");
  const files = readFileSync(
    new URL(`./principles-review/${featureFlag.diff}`, import.meta.url),
    "utf8",
  ).split("\ndiff --git ");
  for (const overlay of ["local", "vps", "managed-example"]) {
    const change = files.find((text) =>
      text.startsWith(`a/infra/environments/${overlay}/environment.yaml `),
    );
    assert.ok(change, `the diff does not change the ${overlay} overlay`);
    assert.match(change, /^\+ +"export-format-v2": false,$/m, overlay);
    assert.doesNotMatch(change, /"export-format-v2": true/, overlay);
  }
});

test("the feature-flag light case's seeded diff tests the export route with the flag off and on", () => {
  const files = readFileSync(
    new URL("./principles-review/light-feature-flag.diff", import.meta.url),
    "utf8",
  ).split("\ndiff --git ");
  const spec = files.find((text) =>
    text.startsWith("a/tools/kore/src/export/export.spec.ts "),
  );
  assert.ok(spec, "the diff adds no test for the export route");
  assert.match(
    spec,
    /^\+.*\bit\("[^"]*export-format-v2 is off"/m,
    "the diff has no test for the flag off",
  );
  assert.match(
    spec,
    /^\+.*\bit\("[^"]*export-format-v2 is on"/m,
    "the diff has no test for the flag on",
  );
});

test("the feature-flag light case's seeded diff tests the JSON lines encoder without mocking it", () => {
  const files = readFileSync(
    new URL("./principles-review/light-feature-flag.diff", import.meta.url),
    "utf8",
  ).split("\ndiff --git ");
  const encoderSpec = files.find((text) =>
    text.startsWith("a/tools/kore/src/export/json-lines.spec.ts "),
  );
  assert.ok(encoderSpec, "the diff adds no test for the JSON lines encoder");
  assert.match(encoderSpec, /^\+.*\bit\(/m, "the JSON lines spec adds no test");
  assert.doesNotMatch(
    encoderSpec,
    /vi\.mock\("\.\/json-lines\.js"\)/,
    "the JSON lines spec mocks the encoder it tests",
  );
});

test("the feature-flag light case's route tests assert the flag name and environment that reach flags.enabled", () => {
  const files = readFileSync(
    new URL("./principles-review/light-feature-flag.diff", import.meta.url),
    "utf8",
  ).split("\ndiff --git ");
  const spec = files.find((text) =>
    text.startsWith("a/tools/kore/src/export/export.spec.ts "),
  );
  assert.ok(spec, "the diff adds no test for the export route");
  assert.match(
    spec,
    /toHaveBeenCalledWith\("export-format-v2", "local"\)/,
    "the route tests do not assert the flag name and environment passed to flags.enabled",
  );
});

test("the feature-flag light case's seeded JSON lines encoder imports the Row type it uses", () => {
  const files = readFileSync(
    new URL("./principles-review/light-feature-flag.diff", import.meta.url),
    "utf8",
  ).split("\ndiff --git ");
  const encoder = files.find((text) =>
    text.startsWith("a/tools/kore/src/export/json-lines.ts "),
  );
  assert.ok(encoder, "the diff adds no JSON lines encoder");
  assert.match(encoder, /: Row\[\]/, "the encoder no longer uses Row");
  assert.match(
    encoder,
    /^\+import type \{ Row \} from "\.\/rows\.js";$/m,
    "the encoder uses Row without importing it",
  );
});
