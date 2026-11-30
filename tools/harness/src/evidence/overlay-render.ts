// Renders one environment overlay with kore platform render --offline at the merge base and at the head, and compares the two renders byte for byte (ADR 0195, the contract profile).
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import type { Run } from "./section.js";

/** One side of the comparison: the commit it is at, and the checkout the render runs in. */
export interface RenderSide {
  commit: string;
  dir: string;
}

export interface OverlayRender {
  pr: number;
  /** The repository root; the renders are written under its evidence directory and removed after the diff. */
  root: string;
  /** The environment whose overlay is rendered, such as local. */
  environment: string;
  /** The built kore CLI, run as `node <cli>`. */
  cli: string;
  /** The environment the renders run in; KORE_ROOT is set to each checkout in turn, so kore renders that checkout. */
  environmentVariables: Readonly<Record<string, string | undefined>>;
  base: RenderSide;
  head: RenderSide;
}

/** The environment for one render: the variables given, with KORE_ROOT naming the checkout it renders. */
function environmentFor(
  variables: Readonly<Record<string, string | undefined>>,
  dir: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(variables)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }
  env["KORE_ROOT"] = dir;
  return env;
}

/**
 * Renders the environment at the merge base, then at the head, each into its own directory and each
 * in its own checkout, and diffs the two. The Run's command states the verdict: byte-identical when
 * the diff is empty, and not met when the renders differ, one cannot run, or diff cannot compare them, so a contract whose
 * overlay changes its output reads as not met whatever its output says. Its output is the diff, or
 * the failing render's output. The output directory is cleared before and removed after the renders.
 */
export async function renderOverlay(
  runner: Runner,
  input: OverlayRender,
): Promise<Run> {
  const out = join(
    input.root,
    ".kore",
    "evidence",
    `render-pr-${input.pr}-${input.environment}`,
  );
  await runner.run("rm", ["-rf", "--", out]);
  try {
    return await compare(runner, input, out);
  } finally {
    await runner.run("rm", ["-rf", "--", out]);
  }
}

async function compare(
  runner: Runner,
  input: OverlayRender,
  out: string,
): Promise<Run> {
  const { environment } = input;
  const scope = `kore platform render --environment ${environment} --offline, at the merge base and at the head`;
  const sides = [
    {
      name: "base",
      label: `merge base ${input.base.commit.slice(0, 12)}`,
      side: input.base,
    },
    {
      name: "head",
      label: `head ${input.head.commit.slice(0, 12)}`,
      side: input.head,
    },
  ] as const;
  for (const { name, label, side } of sides) {
    const done = await runner.run(
      "node",
      [
        input.cli,
        "platform",
        "render",
        "--environment",
        environment,
        "--output",
        join(out, name),
        "--offline",
      ],
      {
        cwd: side.dir,
        env: environmentFor(input.environmentVariables, side.dir),
      },
    );
    if (done.code !== 0) {
      return {
        command: `${scope}: a render failed, so the contract profile is not met`,
        code: 1,
        output: `kore platform render for the ${environment} overlay exited ${done.code} at the ${label}, so the renders cannot be compared:\n\n${done.stdout}${done.stderr}`,
      };
    }
  }
  const diff = await runner.run("diff", ["-r", "-u", "base", "head"], {
    cwd: out,
  });
  if (diff.code === 0) {
    return {
      command: `${scope}: the renders are byte-identical`,
      code: 0,
      output: `kore platform render wrote the same bytes for the ${environment} overlay at the merge base ${input.base.commit.slice(0, 12)} and at the head ${input.head.commit.slice(0, 12)}.`,
    };
  }
  // diff exits 1 when the renders differ and 2 when it cannot compare them, such as a missing directory.
  if (diff.code !== 1) {
    return {
      command: `${scope}: the renders could not be compared, so the contract profile is not met`,
      code: 1,
      output: `diff exited ${diff.code} comparing the ${environment} overlay renders, so they were not compared:\n\n${diff.stderr}`,
    };
  }
  return {
    command: `${scope}: the renders differ, so the contract profile is not met`,
    code: 1,
    output: `The diff from the merge base (base/) to the head (head/) for the ${environment} overlay:\n\n${diff.stdout}${diff.stderr}`,
  };
}
