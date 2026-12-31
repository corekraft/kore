export const HEREDOC = /^<<-?[ \t]*(\\?)(['"]?)([A-Za-z_][\w-]*)\2/;
export const BREAKS = new Set(";&|)");
export const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "su"]);

export const SEARCHES = new Set(["pgrep", "pidof", "ps", "lsof", "fuser"]);
export const BY_NAME = new Set(["pkill", "killall"]);
export const LEADS = new Set(
  "if then elif else while until do ! { --".split(" "),
);
export const WRAPPERS = new Map(
  Object.entries({
    sudo: "ughpCDRTU",
    env: "uCS",
    nice: "n",
    ionice: "cnp",
    timeout: "sk",
    stdbuf: "ioe",
    exec: "a",
    time: "fo",
    command: "",
    builtin: "",
    nohup: "",
    setsid: "",
    busybox: "",
  }),
);
export const SSH_VALUED = "bcDEeFIiJLlmOopQRSWw";
export const ASSIGNMENT = /^([A-Za-z_]\w*)\+?=(.*)/s;
export const VARIABLE = /^\$\{?([A-Za-z_]\w*)\}?$/;
export const PID_FILE = /^\$\(cat [^|;&<>()`]*\.pid(?: 2>\/dev\/null)?\)$/;
export const READERS = new Set(["read", "mapfile", "readarray"]);
export const REDIRECT = /^\d*(?:[<>]|&>)/;
export const BARE_REDIRECT = /^\d*(?:>>?|<|&>>?)$/;
export const PROCESS_ID = /^(?:-?\d+|%.*|\$[!$])$/;
export const EVERY_PROCESS = /^-0*1$/;
export const FUSER_KILLS = /^(?:-[a-z46]*k[a-z46]*|--kill)$/;
export const SENDS_NOTHING = /^-[0lL]$/;
export const PARENT_READ =
  /\bps\b[^\n;|&]*\bppid\b|\$\{?PPID\}?|\bPPid\b|\bpgrep\b[^\n;|&]*\s(?:-P|--parent)\b/;
export const SESSION_UNIT =
  /^(?:user@[\d.]*(?:\.service)?|user-\d+\.slice|user\.slice|session-[\w.-]+\.scope|init\.scope|-\.slice|systemd-logind(?:\.service)?)$/;
export const LOGIN_KILLS = /^(?:terminate-.+|kill-user|kill-session)$/;
export const WAY =
  "Instead, run `hc kill <own terminal>` to stop one of your own terminals, or run `kill <pid>` with a pid that you started, after you read its command line with `ps -p <pid> -o args=`. If you do not know the pid, ask your lead.";

export const ADVICE =
  "Instead, stop your own background command by its task id, or run `kill <pid>` with the pid that you started";
export const OWN_PID = " (`pid=$!`)";
export const DATA = [
  /(?<=\b\w+\+?=\()(?:(?!\$\(|`)[^()])*(?=\))/g,
  /(?<=\[\[[ \t])(?:(?!\]\]|\$\(|`)[^\n])*(?=\]\])/g,
  /(?<=(?:\bcase[ \t][^\n;]*?[ \t]in|;;)\s+)\(?[^()\s;]+(?:[ \t]*\|[ \t]*[^()\s;]+)*\)/g,
];

export interface Heredoc {
  tag: string;
  quoted: boolean;
  pipeline: string[][];
}

export interface Program {
  name: string;
  args: string[];
  xargs: boolean;
}

export interface Run extends Program {
  words: string[];
}
