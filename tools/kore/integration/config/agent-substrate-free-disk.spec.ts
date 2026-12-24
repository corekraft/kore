import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function freeDiskSteps(): Promise<string> {
  const notice = await readFile(
    join(await findRoot(), "infra/charts/platform-substrate/NOTICE"),
    "utf8",
  );
  const steps = /^To free the space of \/var\/lib\/ate by hand\.[^]*?(?=^To rebuild after)/m.exec(notice);
  if (steps === null) {
    throw new Error(
      'The NOTICE of platform-substrate has no section that starts "To free the space of /var/lib/ate by hand." before "To rebuild after".',
    );
  }
  return steps[0];
}

const flat = (text: string) => text.replace(/\s+/g, " ");

const order = (text: string, marks: string[]) => {
  const places = marks.map((mark) => ({ mark, at: flat(text).indexOf(mark) }));
  expect(places.filter(({ at }) => at < 0)).toEqual([]);
  expect(places.toSorted((a, b) => a.at - b.at).map(({ mark }) => mark)).toEqual(marks);
};

test("the free-disk steps turn the sandbox API off and get the owner's yes before they stop a sandbox", async () => {
  order(await freeDiskSteps(), [
    "turn agent-runtime.sandbox-api off, and see that the environment applied it",
    "make the list of the agent sandboxes",
    "The rules above for work, for the holder's confirmation and for the sign-in mark apply here.",
    "only after the owner's yes that names that sandbox, through owner-main",
    "Read the sources again directly before step 2",
    "1. Save the replica counts",
    "--replicas=0",
  ]);
});

test("the free-disk steps delete only the image cache by hand", async () => {
  const deletes = (await freeDiskSteps())
    .split("\n")
    .filter((line) => /-delete$|\brm\b/.test(line.trim()))
    .map((line) => line.trim());

  expect(deletes).toEqual(["ssh <host> sudo find /var/lib/ate/image-cache -xdev -mindepth 1 -delete"]);
});

test("the free-disk steps free actor state only by the holders' delete, when the image cache was not enough", async () => {
  order(await freeDiskSteps(), [
    "find /var/lib/ate/image-cache",
    "rollout status daemonset/atelet",
    "Only if it was not enough",
    "Each holder deletes its own sandboxes by the API",
    "ls -A /var/lib/ate/actors /var/lib/ate/snapshots",
    "If a name stays, stop and ask agent-runtime. Nobody removes it by hand.",
  ]);
});

test("the free-disk steps stop before atelet starts again when disk pressure stays", async () => {
  order(await freeDiskSteps(), [
    "If it stays True, stop and ask agent-runtime",
    "delete pod -l app=atelet",
  ]);
});

test("the free-disk steps turn the sandbox API on again only after the pools are back", async () => {
  order(await freeDiskSteps(), [
    "Keep it off until you finish step 7",
    "7. Set each pool back",
    "After step 7, turn agent-runtime.sandbox-api on again",
  ]);
});
