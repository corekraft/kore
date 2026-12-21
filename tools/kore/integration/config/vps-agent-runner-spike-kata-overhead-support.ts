import assert from "node:assert/strict";
import {
  KATA_TASKS_FILE,
  HANDLER_NAME,
  commandOf,
  readList,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";

export const OVERHEAD_CPU = "100m";
export const OVERHEAD_MEMORY = "200Mi";
export interface OverheadTasks {
  readonly tasks: readonly Task[];
  readonly read: Task;
  readonly pods: Task;
  readonly refuse: Task;
  readonly remove: Task;
  readonly diff: Task;
  readonly apply: Task;
}

function only(tasks: readonly Task[], fragment: string): Task {
  const found = tasks.filter((task) => commandOf(task).includes(fragment));
  assert.equal(
    found.length,
    1,
    `${KATA_TASKS_FILE} needs exactly one command task that runs ${fragment}`,
  );
  return found[0] as Task;
}

export async function readOverheadTasks(): Promise<OverheadTasks> {
  const tasks = await readList(KATA_TASKS_FILE);
  const read = only(tasks, `get runtimeclass ${HANDLER_NAME}`);
  const pods = only(tasks, "get pods");
  const remove = only(tasks, `delete runtimeclass ${HANDLER_NAME}`);
  const diff = only(tasks, "kubectl diff");
  const apply = only(tasks, "kubectl apply");
  const refuse = tasks.find((task) =>
    JSON.stringify(task["ansible.builtin.assert"] ?? {}).includes(
      `${pods.register}.stdout_lines`,
    ),
  );
  assert.ok(
    refuse,
    `${KATA_TASKS_FILE} needs one assert on ${pods.register}.stdout_lines that fails while a pod uses the RuntimeClass`,
  );
  return { tasks, read, pods, refuse, remove, diff, apply };
}
