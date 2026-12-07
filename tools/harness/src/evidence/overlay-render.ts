import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import type { Run } from "./section.js";
import {
  NO_THROWAWAY_NOTE,
  THROWAWAY_FLAG,
  throwawayPasswordFor,
  withStdinPipe,
} from "./throwaway-admin.js";

export interface RenderSide {
  commit: string;
  dir: string;
}

export interface OverlayRender {
  pr: number;
  root: string;
  environment: string;
  cli: string;
  environmentVariables: Readonly<Record<string, string | undefined>>;
  base: RenderSide;
  head: RenderSide;
}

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

function throwawayRender(password: string | undefined) {
  return password === undefined
    ? { args: [], options: {} }
    : { args: [THROWAWAY_FLAG], options: { input: password } };
}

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
  const password = await throwawayPasswordFor(runner, input.cli);
  try {
    const run = await compare(
      withStdinPipe(runner, password),
      { ...input, throwawayAdminPassword: password },
      out,
    );
    return password === undefined
      ? { ...run, output: `${run.output}\n\n${NO_THROWAWAY_NOTE}` }
      : run;
  } finally {
    await runner.run("rm", ["-rf", "--", out]);
  }
}

async function compare(
  runner: Runner,
  input: OverlayRender & { throwawayAdminPassword: string | undefined },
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
        ...throwawayRender(input.throwawayAdminPassword).args,
      ],
      {
        cwd: side.dir,
        env: environmentFor(input.environmentVariables, side.dir),
        ...throwawayRender(input.throwawayAdminPassword).options,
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
