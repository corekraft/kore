import type { Terminals } from "../terminal/index.js";

/**
 * How many agent terminals hc lists live right now: a live terminal that reports
 * a status, so a plain shell is not counted and a finished one is not either.
 * Undefined when hc cannot say, never a guessed zero.
 */
export async function liveSessionCount(
  terminals: Pick<Terminals, "list">,
): Promise<number | undefined> {
  const listed = await terminals.list();
  if ("error" in listed) {
    return undefined;
  }
  return listed.filter(
    (terminal) => terminal.state === "live" && terminal.status !== undefined,
  ).length;
}
