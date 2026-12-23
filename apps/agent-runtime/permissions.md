# Permissions of a signed-in agent sandbox

This list is for the owner. The owner types it into Claude Code after the sign-in. No program of Kore writes a file that accepts a prompt.

## The list

Start `claude` in the work folder. The home folder must not be in the work folder. Keep the default permission mode. Type `/permissions` and add each rule.

```json
{
  "allow": ["Edit(./**)", "Bash(mise run test-related *)", "Bash(mise run build)"],
  "deny": ["Read(~/.claude/**)", "Read(~/.claude.json)"]
}
```

The sandbox image has no `mise` today. The two named commands run only after the image holds it. Add a command for a different toolchain only when the ticket needs it.

## What Claude Code 2.1.357 holds

A rehearsal ran each row with no account and no network. A fake model API asked for one tool call at a time. The sign-in file held a made-up marker.

"Stops" means that the call did not run. The rehearsal had no person, so it did not see a prompt. In a session with a person, expect a prompt there.

| Tool call | With the list |
| --- | --- |
| Edit a file in the work folder | Runs with no prompt |
| Edit a file outside the work folder | Stops |
| Edit `.claude/settings.json` in the work folder | Stops |
| Run a named command | Runs with no prompt |
| Run a named command and a second command | Stops |
| Run a different command that changes a file | Stops |
| Run `ls` in the work folder | Runs with no prompt |
| Read or write the sign-in file with a file tool | Refused by the deny rule |
| Read the sign-in file with `cat` | Refused by the deny rule |
| Search the home folder with `grep` | Stops |
| Read the sign-in file with a program such as Python | Stops |
| Edit the test file, then run the named test command | **Reads the sign-in file with no prompt** |

With no list, `ls` in the work folder ran. Each other call stopped.

## What the list does not do

- It does not protect the sign-in from the agent. A named test command runs the code in the work folder, and the agent can edit that code. Then the code reads the sign-in file, and no prompt appears.
- It does not make each other tool call ask. Claude Code runs some commands that only read, such as `ls`, with no prompt.

Without the two named commands, each test run stops for the owner. The owner then answers a prompt that does not show the test code. A block that the operating system applies was not tried in this sandbox.

The owner chooses after the first ticket.

## Record of the first ticket

Count each prompt that the owner answers. Write one row for each.

| Number | What the prompt asked | Answer |
| ------ | --------------------- | ------ |

## Run the rehearsal again

Do this for each new version of Claude Code. It needs Docker and the `claude` binary of that version on this computer.

```bash
bash apps/agent-runtime/rehearsal/run.sh
```
