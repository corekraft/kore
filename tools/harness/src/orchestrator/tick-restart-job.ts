import { join } from "node:path";

export const TICK_JOB_LABEL = "com.corekraft.kore.orchestrate-tick";

export interface RestartJob {
  node: string;
  harness: string;
  root: string;
  log: string;
}

export function restartJobPath(home: string): string {
  return join(home, "Library", "LaunchAgents", `${TICK_JOB_LABEL}.plist`);
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

function text(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

export function restartJobPlist(job: RestartJob): string {
  const args = [job.node, job.harness, "orchestrate", "tick", "--loop"];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "  <key>Label</key>",
    `  <string>${text(TICK_JOB_LABEL)}</string>`,
    "  <key>ProgramArguments</key>",
    "  <array>",
    ...args.map((arg) => `    <string>${text(arg)}</string>`),
    "  </array>",
    "  <key>WorkingDirectory</key>",
    `  <string>${text(job.root)}</string>`,
    "  <key>RunAtLoad</key>",
    "  <true/>",
    "  <key>KeepAlive</key>",
    "  <dict>",
    "    <key>SuccessfulExit</key>",
    "    <false/>",
    "  </dict>",
    "  <key>StandardOutPath</key>",
    `  <string>${text(job.log)}</string>`,
    "  <key>StandardErrorPath</key>",
    `  <string>${text(job.log)}</string>`,
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}
