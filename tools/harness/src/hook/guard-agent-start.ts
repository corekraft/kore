import { block, type Finding } from "./guard-verdict.js";

const HC_MESSAGE =
  "hc run starts a claude session without the role guards, the writer host-lease refusal or the role tokens, which only harness session spawn applies. " +
  'Instead, launch the session with `harness session spawn --role <role> --name <name> --brief "<brief>"`.';

const namesClaude = (word: string): boolean =>
  word.split("/").pop() === "claude";

const claudeArgument = (arg: string): boolean =>
  arg.split(/[\s;&|()<>"'`]+/).some(namesClaude);

const hcRunVerb = (args: string[]): boolean => {
  const end = args.indexOf("--");
  return (end === -1 ? args : args.slice(0, end)).includes("run");
};

export function checkAgentStart(name: string, args: string[]): Finding {
  return name === "hc" && hcRunVerb(args) && args.some(claudeArgument)
    ? block("bare-agent-start-hc", HC_MESSAGE)
    : null;
}
