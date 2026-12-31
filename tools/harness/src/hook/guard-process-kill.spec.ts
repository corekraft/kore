import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkProcessKill } from "./guard-process-kill.js";
import { rule } from "./guard-process-kill-support.js";
import type { Hit } from "./guard-verdict.js";

vi.mock("./guard-verdict.js", () => ({ block: vi.fn(), warn: vi.fn() }));

const { block, warn } =
  await vi.importMock<typeof import("./guard-verdict.js")>(
    "./guard-verdict.js",
  );

beforeEach(() => {
  vi.mocked(block).mockImplementation((name, message): Hit => ({
    action: "block",
    rule: name,
    message,
  }));
  vi.mocked(warn).mockImplementation((name, message): Hit => ({
    action: "warn",
    rule: name,
    message,
  }));
});

describe("a stop by name", () => {
  it.each([
    "pkill node",
    "pkill -f loadavg",
    "killall node",
    "killall -9 node",
    "/usr/bin/pkill x",
    "\\pkill x",
    "cd /tmp; pkill x",
    "true && pkill x",
    "false || killall x",
    "echo y | pkill x",
    "sleep 1 & pkill x",
    "echo a\npkill x",
    "(pkill x)",
    "{ pkill x; }",
    "if pkill x; then echo done; fi",
    "for n in a b; do pkill $n; done",
    "! pkill x",
    "A=1 sudo -n pkill x",
    "timeout -s KILL 5 pkill x",
    "nice -n 5 pkill x",
    "nohup setsid pkill x",
    "echo x | xargs pkill",
    "echo $(pkill x)",
    'echo "`killall x`"',
    "ssh host 'pkill -f x'",
    'ssh -o BatchMode=yes -p 22 me@host "cd /srv && killall x"',
    "ssh host pkill x",
    "bash -c 'pkill x'",
    "bash -lc 'true; pkill x'",
    "eval pkill x",
    "su -c 'pkill x' agent",
    "ssh host 'bash -s' <<'EOF'\npkill x\nEOF",
    "bash <<EOF\npkill x\nEOF",
    "cat <<EOF\n$(pkill x)\nEOF",
    "ssh host bash <<< 'pkill x'",
    "cat <<'EOF' | ssh host bash\npkill x\nEOF",
    "cat <<EOF |& grep -v y | sh\npkill x\nEOF",
    "case $c in a) pkill x;; esac",
    "case $c in\n  a|b) ;;\n  *) killall x ;;\nesac",
    "echo $(case $c in a) echo;; esac); pkill x",
    "case $c in a) echo;; esac; pkill x",
    "[[ -n $c ]] && pkill x",
    "echo [[ ; pkill x",
    "tools=(a b); pkill x",
    "echo $( (true); pkill x )",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill");
  });
});

describe("a kill that a process search feeds", () => {
  it.each([
    "kill $(pgrep -f x)",
    "kill -9 `pgrep x`",
    'kill -TERM "$(pidof node)"',
    "kill $(ps aux | grep '[h]arness' | awk '{print $2}')",
    "kill $(lsof -t -i:3000)",
    "kill $(bash -c 'pgrep x')",
    "pgrep -f x | xargs kill",
    "pgrep x | xargs -r -n1 kill -9",
    "pgrep x | xargs -I{} sh -c 'kill {}'",
    "ps aux | grep x | awk '{print $2}' | xargs kill",
    "(pgrep a; pgrep b) | xargs kill",
    "{ pgrep a; } | xargs kill",
    "xargs kill < <(pgrep x)",
    "xargs -a <(pgrep x) kill",
    'for p in $(pgrep -f "harness.mjs pr evidence"); do kill $p; done',
    'pids=$(pgrep x); kill "$pids"',
    "pids=$(pgrep x)\nfor p in $pids; do kill -9 ${p}; done",
    'local pids=($(pgrep x)); kill "${pids[@]}"',
    'mapfile -t pids < <(pgrep x); kill "${pids[@]}"',
    'read -r p <<< "$(pgrep x)"; kill $p',
    'pgrep x | while read -r p; do kill "$p"; done',
    "ps -eo pid,cmd | while read pid cmd; do kill $pid; done",
    'while read p; do kill "$p"; done < <(pgrep x)',
    "pgrep x | while read; do kill $REPLY; done",
    'set -- $(pgrep x); kill "$1"',
    "ssh host 'kill $(pgrep x)'",
    'ssh host "kill \\$(pgrep x)"',
    'ssh host "kill $(pgrep x)"',
    'echo "$(kill $(pgrep x))"',
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill");
  });
});

describe("a kill of an unnamed process beside a process search", () => {
  it.each([
    "kill $PID && pgrep -f server",
    "read p < ids; pgrep x; kill $p",
    "p=12; p=$(pgrep x); kill $p",
    "for p in 12 $(pgrep x); do kill $p; done",
    "pgrep x > pids; kill $(cat pids)",
    "pgrep x; kill -TERM -$(cat pgid)",
    "ps aux; echo 12 | xargs kill",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill");
  });
});

describe("a kill of every process", () => {
  it.each([
    "kill -1 -1",
    "kill -9 -1",
    "kill -KILL -1",
    "kill -s TERM -1",
    "kill -n 9 -1",
    "kill -- -1",
    "kill -9 -- -1",
    'kill -TERM "-1"',
    "kill -9 123 -1",
    "ssh host 'kill -9 -1'",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill");
  });
});

describe("a stop by an open file or port", () => {
  it.each([
    "fuser -k 3000/tcp",
    "fuser --kill /var/log/x",
    "sudo fuser -mk /mnt",
    "fuser -TERM -ik 80/tcp",
    "kill $(fuser 3000/tcp 2>/dev/null)",
  ])("is refused: %s", (command) => {
    expect(rule(command)).toBe("process-kill");
  });

  it.each(["fuser 3000/tcp", "fuser -v -n tcp 80", "fuser -KILL -l"])(
    "is allowed: %s",
    (command) => {
      expect(rule(command)).toBeUndefined();
    },
  );
});

describe("a stop by a process id", () => {
  it.each([
    "kill 1234",
    "kill -9 1234 5678",
    "kill -s TERM 1234",
    "kill -1 1234",
    "kill -9 -- -4321",
    "kill -1",
    "kill -0 -1",
    "kill -s 0 $pid; pgrep x",
    "kill -l",
    "kill %1",
    "kill $!",
    "sleep 60 & pid=$!; kill $pid",
    "kill $(cat server.pid)",
    "server & pid=$!; pgrep -f server; kill $pid",
    'kill "$(cat $dir/a.pid 2>/dev/null)"; pgrep -af a',
    "pid=$(cat a.pid); pgrep x; kill ${pid}",
    "for p in 356 872; do kill $p; done; pgrep -P 24",
    "pgrep -f x",
    "pgrep -f x; ps aux | grep x",
    "pgrep -f x; kill 1234 2>/dev/null || true",
    "pgrep -f x; kill -9 %1 > /tmp/log 2>&1",
    "sleep 9 & pgrep sleep; kill $!",
    "kill $pid; ps -p $pid",
    "kill -0 $(pgrep x)",
    "while kill -0 $pid; do pgrep -P $pid; done",
  ])("is allowed: %s", (command) => {
    expect(rule(command)).toBeUndefined();
  });
});

describe("a command that only holds the word as text", () => {
  it.each([
    "grep pkill file",
    "grep -E 'pkill|killall' file",
    "echo pkill",
    'echo "never run; pkill x"',
    "echo 'kill $(pgrep x)'",
    "man pkill",
    "which killall",
    "command -v pkill",
    "git log --grep=pkill",
    "ls # then pkill x",
    "cat > notes.md <<'EOF'\npkill x\nEOF",
    "git commit -m \"$(cat <<'EOF'\nfix: don't pkill (or `killall`)\nEOF\n)\"",
    "ssh host 'grep pkill /var/log/x'",
    "echo $((1 + 2)) pkill",
    "tools=(pkill killall)",
    "[[ $c =~ (pkill|killall) ]]",
    "if [[ $c == @(pkill|killall) || -z $c ]]; then echo; fi",
    "case $c in pkill|killall) echo no;; esac",
    "case $c in\n  (pkill) echo no ;;\n  killall) echo no ;;\nesac",
    "cat <<'EOF' | grep x\npkill x\nEOF",
    "cat > n <<'EOF'; ssh host ls\npkill x\nEOF",
    "echo $( (true) ) killall",
  ])("is allowed: %s", (command) => {
    expect(rule(command)).toBeUndefined();
  });
});

describe("the refusal", () => {
  it("says to stop the agent's own background command by its process id", () => {
    expect(checkProcessKill("pkill x")?.message).toBe(
      "`pkill` stops each process that matches, also the sessions of other lanes. " +
        "Instead, stop your own background command by its task id, or run `kill <pid>` with the pid that you started (`pid=$!`). " +
        "If you do not know the pid, ask your lead.",
    );
  });

  it("names a kill of every process", () => {
    expect(checkProcessKill("kill -9 -1")?.message).toMatch(
      /^`kill` with the target -1 stops every process of your user, /,
    );
  });

  it("says that the target is not proven, and to run the kill on its own", () => {
    const message = checkProcessKill("kill $SERVER_PID; lsof -i:3000")?.message;
    expect(message).toMatch(
      /^This `kill` has a target that is not proven to be your pid, in a command that runs a process search/,
    );
    expect(message).toContain("in its own command, with no process search");
  });
});
