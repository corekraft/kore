import assert from "node:assert/strict";
import { test } from "vitest";
import {
  PLAYBOOK,
  readRoot,
  taskNamed,
  tasksIn,
} from "./vps-kernel-reboot-support.js";

const STOP = "Stop the agent panes before the reboot";
const READ_TASK = "Read kernel-reboot-in-window for the agent pane stop";
const WINDOW_TASK = "Run the agent pane stop inside the reboot window";
const PLAIN_TASK = "Run the agent pane stop";

type Env = Readonly<Record<string, boolean>>;

type Node =
  | { kind: "ident"; name: string }
  | { kind: "not"; operand: Node }
  | { kind: "and" | "or"; left: Node; right: Node };

function parseWhen(expression: string): Node {
  const tokens =
    expression
      .replace(/\|\s*bool\b/g, "")
      .match(/\(|\)|\band\b|\bor\b|\bnot\b|[a-z_]+/g) ?? [];
  let at = 0;
  const peek = (): string | undefined => tokens[at];
  const take = (): string => {
    const token = tokens[at];
    assert.ok(token !== undefined, `the condition ends early: ${expression}`);
    at += 1;
    return token;
  };
  const atom = (): Node => {
    const token = take();
    if (token === "not") {
      return { kind: "not", operand: atom() };
    }
    if (token === "(") {
      const inner = or();
      assert.equal(take(), ")", `a closing bracket in ${expression}`);
      return inner;
    }
    assert.match(token, /^[a-z_]+$/, `a variable in ${expression}`);
    return { kind: "ident", name: token };
  };
  const and = (): Node => {
    let node = atom();
    while (peek() === "and") {
      take();
      node = { kind: "and", left: node, right: atom() };
    }
    return node;
  };
  const or = (): Node => {
    let node = and();
    while (peek() === "or") {
      take();
      node = { kind: "or", left: node, right: and() };
    }
    return node;
  };
  const root = or();
  assert.equal(at, tokens.length, `the whole condition parses: ${expression}`);
  return root;
}

function holds(node: Node, env: Env): boolean {
  if (node.kind === "ident") {
    const value = env[node.name];
    if (value === undefined) {
      throw new Error(`the condition reads ${node.name}, which is not set`);
    }
    return value;
  }
  if (node.kind === "not") {
    return !holds(node.operand, env);
  }
  if (node.kind === "and") {
    return holds(node.left, env) && holds(node.right, env);
  }
  return holds(node.left, env) || holds(node.right, env);
}

function whenOf(task: string, indent: number): string {
  const line = task.match(new RegExp(`^ {${indent}}when: (.+)$`, "m"))?.[1];
  assert.ok(line !== undefined, "the task has a when condition");
  return line;
}

function stopBlock(playbook: string): string {
  const stop = taskNamed(tasksIn(playbook), STOP);
  return stop.slice(0, stop.search(/^ {2}rescue:\n/m));
}

function nestedTasks(playbook: string): Array<{ name: string; text: string }> {
  return stopBlock(playbook)
    .split(/^ {4}- name: /m)
    .slice(1)
    .map((chunk) => {
      const [name = "", ...body] = chunk.split("\n");
      return { name, text: body.join("\n") };
    });
}

function nestedNamed(playbook: string, name: string): string {
  const task = nestedTasks(playbook).find((item) => item.name === name);
  assert.ok(task, `the stop block has the task "${name}"`);
  return task.text;
}

async function runsOf(env: Env): Promise<string[]> {
  const playbook = await readRoot(PLAYBOOK);
  const blockWhen = parseWhen(whenOf(taskNamed(tasksIn(playbook), STOP), 2));
  if (!holds(blockWhen, env)) {
    return [];
  }
  return [WINDOW_TASK, PLAIN_TASK].filter((name) =>
    holds(parseWhen(whenOf(nestedNamed(playbook, name), 6)), env),
  );
}

const CHECK_MODE_OFF = { ansible_check_mode: false };

test("with kernel-reboot-in-window on and the clock inside the window, the stop runs with --window and the plain stop does not run", async () => {
  const runs = await runsOf({
    ...CHECK_MODE_OFF,
    kernel_reboot_resuming: false,
    kernel_reboot_window_flag: true,
    kernel_reboot_clock_in_window: true,
  });
  assert.deepEqual(runs, [WINDOW_TASK]);
  const playbook = await readRoot(PLAYBOOK);
  assert.match(
    nestedNamed(playbook, WINDOW_TASK),
    /^ {6}ansible\.builtin\.command:\n {8}argv:\n {10}- "\{\{ kore_agent_panes_command \}\}"\n {10}- stop\n {10}- --window\n {6}changed_when: true$/m,
  );
});

test("with kernel-reboot-in-window on and the clock outside the window, the stop runs without --window, as on main", async () => {
  const runs = await runsOf({
    ...CHECK_MODE_OFF,
    kernel_reboot_resuming: false,
    kernel_reboot_window_flag: true,
    kernel_reboot_clock_in_window: false,
  });
  assert.deepEqual(runs, [PLAIN_TASK]);
});

test("with kernel-reboot-in-window off, the stop runs without --window, as on main, and the window stop never runs", async () => {
  const runs = await runsOf({
    ...CHECK_MODE_OFF,
    kernel_reboot_resuming: false,
    kernel_reboot_window_flag: false,
    kernel_reboot_clock_in_window: true,
  });
  assert.deepEqual(runs, [PLAIN_TASK]);
  const playbook = await readRoot(PLAYBOOK);
  assert.match(
    nestedNamed(playbook, PLAIN_TASK),
    /^ {6}ansible\.builtin\.command:\n {8}argv:\n {10}- "\{\{ kore_agent_panes_command \}\}"\n {10}- stop\n {6}changed_when: true$/m,
  );
});

test("the stop block reads kernel-reboot-in-window by name from the vps overlay, and both stop tasks gate on that read", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.match(
    nestedNamed(playbook, READ_TASK),
    /^ {6}ansible\.builtin\.set_fact:\n {8}kernel_reboot_window_flag: .*features\['kernel-reboot-in-window'\]/m,
  );
  assert.match(
    whenOf(nestedNamed(playbook, WINDOW_TASK), 6),
    /kernel_reboot_window_flag \| bool/,
  );
  assert.match(
    whenOf(nestedNamed(playbook, PLAIN_TASK), 6),
    /kernel_reboot_window_flag \| bool/,
  );
});

test("a resumed run stops nothing and reads no clock, whatever the flag says", async () => {
  const runs = await runsOf({
    ...CHECK_MODE_OFF,
    kernel_reboot_resuming: true,
    kernel_reboot_window_flag: true,
  });
  assert.deepEqual(runs, []);
});

test("only the window task passes --window, and it is the only --window in the playbook", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.equal(playbook.match(/--window/g)?.length ?? 0, 1);
  const passing = nestedTasks(playbook).filter((item) =>
    item.text.includes("--window"),
  );
  assert.deepEqual(
    passing.map((item) => item.name),
    [WINDOW_TASK],
  );
});
