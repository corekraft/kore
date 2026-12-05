import { describe, expect, it } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import { githubTriagePorts, repositoryOf } from "./github.js";

function fake(...replies: Partial<RunResult>[]) {
  const calls: { args: readonly string[]; input?: string | undefined }[] = [];
  const runner = {
    run: (
      _command: string,
      args: readonly string[],
      options?: { input?: string },
    ) => {
      calls.push({ args, input: options?.input });
      return Promise.resolve({
        code: 0,
        stdout: "",
        stderr: "",
        ...replies[calls.length - 1],
      });
    },
  } as unknown as Runner;
  return { calls, ports: githubTriagePorts(runner, "/repo", "o/r"), runner };
}

describe("the GitHub reads and writes triage uses", () => {
  it("lists the open needs-triage issues with their label names", async () => {
    const { calls, ports } = fake({
      stdout: JSON.stringify([
        { number: 5, title: "T", body: "B", labels: [{ name: "shape:impl" }] },
      ]),
    });

    expect(await ports.issues()).toEqual([
      { number: 5, title: "T", body: "B", labels: ["shape:impl"] },
    ]);
    expect(calls[0]?.args.join(" ")).toBe(
      "issue list --state open --label needs-triage --limit 1000 --json number,title,body,labels --repo o/r",
    );
  });

  it("refuses a full list rather than act on part of it", async () => {
    const many = Array.from({ length: 1000 }, (_, number) => ({
      number,
      title: "",
      body: "",
      labels: [],
    }));
    const { ports } = fake({ stdout: JSON.stringify(many) });

    await expect(ports.issues()).rejects.toThrow(
      /1000.*by hand until fewer than 1000/,
    );
  });

  it("lists the repository's label names", async () => {
    const { calls, ports } = fake({
      stdout: JSON.stringify([{ name: "shape:impl" }]),
    });

    expect(await ports.repositoryLabels()).toEqual(["shape:impl"]);
    expect(calls[0]?.args.join(" ")).toBe(
      "label list --limit 1000 --json name --repo o/r",
    );
  });

  it("refuses output it cannot read", async () => {
    const { ports } = fake({ stdout: "oops" });

    await expect(ports.issues()).rejects.toThrow("unreadable");
  });

  it("reads the comment bodies and the linked blockers", async () => {
    const { calls, ports } = fake(
      { stdout: JSON.stringify({ comments: [{ body: "hi" }] }) },
      { stdout: "7\n9\n" },
    );

    expect(await ports.comments(5)).toEqual(["hi"]);
    expect(await ports.blockers(5)).toEqual([7, 9]);
    expect(calls[1]?.args).toContain(
      "repos/o/r/issues/5/dependencies/blocked_by",
    );
  });

  it("links a blocker by its database id", async () => {
    const { calls, ports } = fake({ stdout: "4242\n" });

    await ports.link(5, 7);

    expect(calls[0]?.args).toContain("repos/o/r/issues/7");
    expect(calls[1]?.args).toContain("issue_id=4242");
  });

  it("sends a comment on stdin and every label change in one edit", async () => {
    const { calls, ports } = fake();

    await ports.comment(5, "body");
    await ports.relabel(5, ["a"], ["b"]);

    expect(calls[0]).toEqual({
      args: ["issue", "comment", "5", "--body-file", "-", "--repo", "o/r"],
      input: "body",
    });
    expect(calls[1]?.args.join(" ")).toBe(
      "issue edit 5 --add-label a --remove-label b --repo o/r",
    );
  });
});

describe("the failures a triage write reports", () => {
  it("names the issue and the blocker when an edge cannot be linked", async () => {
    const { ports } = fake({ code: 1, stderr: "Not Found" });

    await expect(ports.link(5, 7)).rejects.toThrow(
      /#5.*#7.*Not Found.*Blocked by:.*rerun triage run/,
    );
  });

  it("asks gh which repository it writes to, and refuses no answer", async () => {
    const named = fake({ stdout: JSON.stringify({ nameWithOwner: "o/r" }) });
    expect(await repositoryOf(named.runner, "/repo")).toBe("o/r");

    const unnamed = fake({ stdout: "{}" });
    await expect(repositoryOf(unnamed.runner, "/repo")).rejects.toThrow(
      "which repository",
    );
  });

  it("names the failed call and gh's cause", async () => {
    const { ports } = fake({ code: 1, stderr: "no auth" });

    await expect(ports.comment(5, "x")).rejects.toThrow(
      /gh issue comment 5.*no auth.*gh auth status/,
    );
  });
});
