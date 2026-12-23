# agent-terminal

A command for the person who signs in to Claude Code in an agent sandbox. It runs on the Mac of that person. Python 3 is all it needs. It reads [ws.py](../../apps/agent-runtime/image/ws.py) from this repository.

Today it holds the first half: [access.py](access.py) signs the person in with the device flow and reads the agent sandbox. It does not open the terminal yet.

- The service is reached through `kubectl port-forward`. The URL names the service, the address option names the local port, and the CA file names the authority. The certificate and the host name are checked. No option skips the check.
- The issuer is reached directly, and the trust store of the system checks it. The CA file is not used for it.
- The token stays in memory. The command writes no file and starts no program.
- It accepts only an agent sandbox with the mark for sign-in.

Run the tests with `mise run test-agent-runtime`.
