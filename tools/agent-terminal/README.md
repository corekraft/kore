# agent-terminal

A command for the person who signs in to Claude Code in an agent sandbox. It runs on the Mac of that person, on Python 3.13.5 that `mise exec python@3.13.5` gives. It reads [ws.py](../../apps/agent-runtime/image/ws.py) from this repository.

[access.py](access.py) reaches the service and reads the agent sandbox. [terminal.py](terminal.py) opens its terminal.

- The service is reached through `kubectl port-forward`. The URL names the service, the address option names the local port, and the CA file names the authority. The certificate and the host name are checked. No option skips the check.
- It accepts only an agent sandbox with the mark for sign-in.
- When the connection is cut, or nothing comes from the service for 90 seconds, it stops and says to run the command again.
- It puts your terminal back to normal when the terminal ends, when a connection is cut, and when the command is stopped. `kill -9` is the exception: run `reset` then.

Run the tests with `mise run test-agent-runtime`.
