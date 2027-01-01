import { expect, test } from "vitest";
import {
  listStep,
  notice,
  ownerYes,
  part,
  rebuild,
  record,
  removal,
  serviceEnds,
  template,
  warning,
  withWork,
} from "./agent-substrate-actor-directories-support.js";

test("the list step counts the names in the directories before the delete, and matches none", async () => {
  const step = await listStep();

  expect(step).toContain(
    "`/var/lib/ate/actors` has more names, counted over all nodes, than there are records.",
  );
  expect(step).toContain(
    "`/var/lib/ate/snapshots` has more names, counted over all nodes, than there are records.",
  );
  expect(step).not.toContain("A name in a directory matches no record");
  expect(step).toContain(
    "The list of a holder and the records of that holder differ.",
  );
});

test("after the delete by the API, a name left in a directory stops the step and nobody removes it", async () => {
  const step = await listStep();

  expect(
    step.indexOf("Then each holder deletes its own sandboxes"),
  ).toBeLessThan(
    step.indexOf("Go on only when both directories are empty on each node"),
  );
  expect(step).toContain(
    "If a name stays there, stop and ask agent-runtime. Nobody removes it by hand.",
  );
});

test("the rebuild puts each directory name in its request, and the decision accepts exactly those names", async () => {
  const guard = await rebuild();

  expect(guard).toContain(
    "A directory of an actor on a node that the list does not name stops the rebuild",
  );
  expect(guard).toContain("Do not use its two count rules.");
  expect(guard).toContain(
    "So the request gives each record and each name that you found in the directories.",
  );
  expect(guard).toContain("The decision accepts exactly those names.");
  expect(guard).toContain("Read the sources again directly before step 1");
  expect(guard).toContain(
    "If they show a sandbox or a directory name that the request does not give, stop.",
  );
});

test("a sandbox with a sign-in or with work goes only after the owner's yes, in all three cases", async () => {
  expect(await listStep()).toContain(
    `Delete a sandbox with a sign-in or work, or in doubt, ${ownerYes}`,
  );
  expect(await rebuild()).toContain(
    `A sandbox with a sign-in or work, or in doubt, goes ${ownerYes}`,
  );
  expect(await removal()).toContain(
    `Delete a sandbox with a sign-in or work, or in doubt, ${ownerYes}`,
  );
});

test("that yes stands before the first step that can remove actor state, the worker pools included", async () => {
  expect(await listStep()).toContain(
    "That yes stands before the first command that can remove actor state, also before a worker pool goes.",
  );
  expect(await rebuild()).toContain(
    "That yes stands before you delete a worker pool in step 1",
  );
});

test("a sandbox with work is guarded like one with a sign-in, a throwaway local cluster included", async () => {
  const guard = await rebuild();

  expect(guard).toContain(
    "Tell the holder of each agent sandbox with a sign-in or work first.",
  );
  expect(guard).toContain(
    "hold stored data, or an agent sandbox with a sign-in or work.",
  );
  expect(guard).toContain(
    "On a throwaway local cluster with no agent sandbox that has a sign-in or work, no decision is necessary.",
  );
  expect(guard).toContain(
    "Treat a sandbox with no record as one with a sign-in or work.",
  );
  expect(await warning()).toContain(
    "While an agent sandbox with a sign-in or work runs, change no worker pool",
  );
});

test("the record says that the owner's yes refines the money record, who decided it and why", async () => {
  const head = await part(record, "Refines:", "## Decision");

  expect(head).toContain(
    "0222-the-owner-keeps-only-money.md), for the delete of an agent sandbox with a sign-in or work",
  );
  expect(head).toContain(
    "Owner-main decided on 2026-12-24 that this delete needs the owner's yes.",
  );
  expect(head).toContain("Nobody can bring back a sign-in or lost work.");
});

test("the template record names the same consenter for that list", async () => {
  const conditions = await part(
    template,
    "Its conditions are:",
    "The golden digest of the new template",
  );

  expect(conditions).toContain(
    "For each sandbox with a sign-in or work, or in doubt, on that list, the decision is the owner's yes that names it, through owner-main.",
  );
});

test("no source shows work, so a sandbox is free only after its holder confirms it on the ticket", async () => {
  const step = await listStep();

  expect(withWork.filter((sentence) => !step.includes(sentence))).toEqual([]);
  expect(await rebuild()).toContain(
    "The rules of that step for work, for the holder's confirmation and for the sign-in mark apply here, too.",
  );
});

test("the chart NOTICE calls the user of a sandbox its holder, and never its owner", async () => {
  const chart = await warning();

  expect(chart).toContain("Its holder must sign in again");
  expect(chart).toContain("So first tell the holder of each such sandbox.");
  expect(await part(notice, "While ", "To rebuild after")).not.toMatch(
    /\b(its owner|owner of)\b/i,
  );
});

test("an end by the service is told apart from a delete, with what is lost, and is no way round the yes", async () => {
  const step = await listStep();

  expect(step).toContain("A delete by a person or a session has these rules.");
  expect(serviceEnds.filter((sentence) => !step.includes(sentence))).toEqual(
    [],
  );
  expect(step).not.toContain("Or wait until the service ends each sandbox");
});

test("a person or a session waits for the time end of a sandbox with work only after the owner's yes", async () => {
  const step = await listStep();

  expect(step).toContain(
    "As a step of this procedure, you can wait for the time end of a sandbox with a sign-in or work, or in doubt, only after the owner's yes that names that sandbox, through owner-main.",
  );
  expect(step).toContain(
    "The service itself ends a sandbox at its time and asks nobody.",
  );
});

test("the image change has one consenter for a sandbox with a sign-in, work or doubt", async () => {
  const steps = await part(
    record,
    "A change of the sandbox image has these steps",
    "3. Record the golden digest",
  );
  const afterTheGeneralWay = steps
    .split("names for destruction of data.")
    .slice(1);

  expect(afterTheGeneralWay).toHaveLength(3);
  expect(
    afterTheGeneralWay.filter(
      (after) =>
        !after
          .trimStart()
          .startsWith(
            "For a sandbox with a sign-in or work, or in doubt, that is the owner, through owner-main.",
          ),
    ),
  ).toEqual([]);
});
