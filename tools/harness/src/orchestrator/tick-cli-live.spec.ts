import { describe, expect, it } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import { TickCli } from "./tick-cli.js";

const SESSIONS = "/main/.kore/state/sessions";

const closed = JSON.stringify({ closedAt: "t" });

describe("TickCli livePanes", () => {
  it("lists every live-proof pane, whatever the ticket, and no idea pane", async () => {
    const files: Record<string, string> = {
      "live-proof-8.json": closed,
      "live-proof-9.json": closed,
      "idea-0001-writer.json": closed,
    };
    const fs = {
      readdir: () => Promise.resolve(Object.keys(files)),
      readFile: (path: string) =>
        Promise.resolve(files[path.slice(SESSIONS.length + 1)] ?? ""),
    } as unknown as FileSystem;
    const cli = new TickCli(
      {} as Runner,
      "/repo",
      fs,
      {
        sessions: SESSIONS,
        plans: "/plans",
        checkout: "/repo",
      },
      {} as never,
    );

    expect(await cli.livePanes()).toEqual([
      { name: "live-proof-8", state: "closed" },
      { name: "live-proof-9", state: "closed" },
    ]);
  });
});

describe("TickCli loopProofPanes", () => {
  it("lists every scheduled proof pane and no live-proof ticket pane", async () => {
    const files: Record<string, string> = {
      "loop-proof-openbao-20261204.json": closed,
      "live-proof-8.json": closed,
    };
    const fs = {
      readdir: () => Promise.resolve(Object.keys(files)),
      readFile: (path: string) =>
        Promise.resolve(files[path.slice(SESSIONS.length + 1)] ?? ""),
    } as unknown as FileSystem;
    const cli = new TickCli(
      {} as Runner,
      "/repo",
      fs,
      { sessions: SESSIONS, plans: "/plans", checkout: "/repo" },
      {} as never,
    );

    expect(await cli.loopProofPanes()).toEqual([
      { name: "loop-proof-openbao-20261204", state: "closed" },
    ]);
  });
});

describe("TickCli loopProofReport", () => {
  it("reads the report the pane wrote in its own worktree, not in the checkout", async () => {
    const read: string[] = [];
    const fs = {
      exists: () => Promise.resolve(true),
      readFile: (path: string) => {
        read.push(path);
        return Promise.resolve(
          path.startsWith(SESSIONS)
            ? JSON.stringify({ worktree: { path: "/tree" } })
            : JSON.stringify({
                outcome: "done",
                summary: "s",
                seq: 1,
                at: "t",
              }),
        );
      },
    } as unknown as FileSystem;
    const cli = new TickCli(
      {} as Runner,
      "/repo",
      fs,
      { sessions: SESSIONS, plans: "/plans", checkout: "/repo" },
      {} as never,
    );

    await cli.loopProofReport("loop-proof-otlp-20261204");

    expect(read[1]).toBe("/tree/.kore/report/loop-proof-otlp-20261204.json");
  });
});
