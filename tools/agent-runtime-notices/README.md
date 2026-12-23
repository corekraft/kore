# The script of the notices

A marked agent sandbox holds the sign-in of its owner. agent-runtime keeps each
notice about it. This script reads the list and gives each new notice to the
owner. It uses no model.

```sh
mise exec python@3.13.5 -- python3 tools/agent-runtime-notices/notices.py \
  --list 'the command that prints the list of agent sandboxes as JSON' \
  --inbox /path/to/the/inbox/of/the/owner \
  --state /path/to/the/state.json \
  --every 300
```

- `--list` runs as one command, without a shell. Its caller must see each marked
  agent sandbox, or the script reports a sandbox that it cannot see as gone.
- `--inbox` gets one line for each entry. The script writes this file first. If
  the write fails, the script stops with exit code 1.
- `--send` names a command that takes the line as its last argument. Give it one
  time for each receiver. With no `--send`, the script runs `hc send owner-main`
  and then `hc send owner-relay`. A failed send does not stop the next one.
  The next read sends it again, with no second line in the inbox.
- `--state` keeps the last list and the written entries. Only its user can read
  it.
- `--every` gives the seconds between two reads. With no `--every`, the script
  reads one time.

The script writes an entry for each new notice. It also writes an entry when the
list loses a marked agent sandbox with no recorded sign-out. It writes one entry when
it cannot read the list for 15 minutes.

## The watchdog

The script cannot report that it stopped. Run a second command for this, on a
timer each 5 minutes:

```sh
mise exec python@3.13.5 -- python3 tools/agent-runtime-notices/notices.py \
  --watchdog --state /path/to/the/state.json
```

It says nothing while the script reads the list. When the last read is 25 minutes
old, it sends one line to each `--send` command, one time for that stop. With no
`--send`, it runs `hc send owner-relay`. A failed send goes again at the next run.

## Run it as a service

The folder [units](units/) holds a user unit for the script, and a user unit and
a timer for the watchdog. Each unit takes its values from the file
`~/.config/agent-runtime-notices/env`:

```sh
PATH=/the/directories/of/python3/hc/and/the/list/command:/usr/bin
NOTICES_SCRIPT=/path/to/tools/agent-runtime-notices/notices.py
NOTICES_LIST=the command that prints the list
NOTICES_INBOX=/path/to/the/inbox/of/the/owner
```

The file holds no token and no secret. The command of `NOTICES_LIST` gets the
identity of its caller by itself. The identity of this reader is not set yet: see
[the API knows its caller from a verified platform token](https://github.com/corekraft/kore/issues/8456).

To install the units, copy the three files to `~/.config/systemd/user/`. Then run:

```sh
loginctl enable-linger
systemctl --user daemon-reload
systemctl --user enable --now agent-runtime-notices.service agent-runtime-notices-watchdog.timer
```

Without the first command, the units stop when you log out.

Run the tests from the root of the repository:

```sh
python3 -B -m unittest discover -s tools/agent-runtime-notices
```
