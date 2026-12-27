# agent-terminal

A command for the person who signs in to Claude Code in an agent sandbox. It runs on the Mac of that person, on Python 3.13.5 that `mise exec python@3.13.5` gives. It reads [ws.py](../../apps/agent-runtime/image/ws.py) from this repository.

[access.py](access.py) signs the person in with the device flow and reads the agent sandbox. [terminal.py](terminal.py) opens its terminal.

```
mise exec python@3.13.5 -- python3 tools/agent-terminal/agent_terminal.py --service https://<name in the certificate> --address 127.0.0.1:<port> --ca <CA file> --issuer <issuer URL> --client-id <client> <sandbox id>
```

Run it in a terminal. No option has a default for your environment.

- The service is reached through `kubectl port-forward`. The URL names the service, the address option names the local port, and the CA file names the authority. The certificate and the host name are checked. No option skips the check.
- The issuer is reached directly, and the trust store of the system checks it. The CA file is not used for it.
- The token stays in memory. The command writes no file and starts no program other than `hc`, which never gets the token.
- It accepts only an agent sandbox with the mark for sign-in.
- In an hc terminal (`HC_TERMINAL_ID` is set), it sets the label `where` to `sandbox <first 8 characters of the id>`, plus ` ticket <n>` with `--ticket <n>`, so `hc ls --table` shows it, and puts the old value back at the end (not after `kill -9`).
- When the connection is cut, it asks you to press Enter. Then it connects to the same agent sandbox again. It never connects again without your key press, and keys that you typed before the question do not count. While the service still holds the cut terminal open, it says so and asks again.
- When nothing comes from the service for 90 seconds, it says that the terminal ended and asks in the same way.
- A sign-in lasts a few minutes. A connection after that answers 401: run the command again and confirm the sign-in in the browser. The shell in the agent sandbox keeps running while its terminal is closed.
- Before it opens the terminal, it shows the end warning of the agent sandbox, if there is one. If it cannot read the warning, it says why and opens the terminal.
- It puts your terminal back to normal when the terminal ends, when a connection is cut, and when the command is stopped. `kill -9` is the exception: run `reset` then.

Run the tests with `mise run test-agent-runtime`.
