const SEPARATOR = /&&|\|\||[;|&\n]/;
const ASSIGNMENT = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/;
const HARNESS = /^(?:.*\/)?harness(?:\.mjs|\.sh)?$/;
const PR_NUMBER = /^#?(\d+)$/;

const READS = new Set(["agent read", "pane read"]);
const RAW = new Set(["agent prompt", "pane send-text", "pane send-keys"]);

export interface MainCommand {
  loop: boolean;
  prChecks: string[];
  reads: number;
  signed: number;
  raw: number;
}

const words = (segment: string): string[] =>
  segment.trim().replace(ASSIGNMENT, "").split(/\s+/);

function classify(segment: string, into: MainCommand): void {
  const tokens = words(segment);
  const [program = ""] = tokens;
  if (
    program === "sleep" ||
    program === "until" ||
    (program === "for" && /\bseq\b/.test(segment))
  ) {
    into.loop = true;
  }
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    const pair = `${next ?? ""} ${tokens[i + 2] ?? ""}`.trim();
    if (token === "gh" && next === "pr" && tokens[i + 2] === "checks") {
      const pr = PR_NUMBER.exec(tokens[i + 3] ?? "");
      if (pr) {
        into.prChecks.push(pr[1] ?? "");
      }
    } else if (token === "herdr") {
      into.reads += READS.has(pair) ? 1 : 0;
      into.raw += RAW.has(pair) ? 1 : 0;
    } else if (HARNESS.test(token) && next === "session") {
      into.signed += tokens[i + 2] === "send" ? 1 : 0;
    }
  });
}

export function mainCommand(command: string): MainCommand {
  const found: MainCommand = {
    loop: false,
    prChecks: [],
    reads: 0,
    signed: 0,
    raw: 0,
  };
  for (const segment of command.split(SEPARATOR)) {
    classify(segment, found);
  }
  return found;
}
