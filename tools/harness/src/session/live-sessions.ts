import type { Terminals } from "../terminal/index.js";

export async function liveSessionCount(
  terminals: Pick<Terminals, "list">,
): Promise<number | { error: string }> {
  const listed = await terminals.list({ withoutLabels: true });
  if ("error" in listed) {
    return { error: listed.error.message };
  }
  return listed.filter(
    (terminal) => terminal.state === "live" && terminal.status !== undefined,
  ).length;
}
