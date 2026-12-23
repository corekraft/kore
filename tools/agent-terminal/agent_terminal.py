import argparse
import functools
import os
import sys
import time

import access
import terminal


def say(message):
    print(message, file=sys.stderr, flush=True)


def parser():
    described = argparse.ArgumentParser(
        prog="agent_terminal.py",
        description="Open the terminal of an agent sandbox that has the mark for sign-in, to sign in to Claude Code.",
    )
    described.add_argument("--service", required=True, help="the URL of agent-runtime, as its certificate names it")
    described.add_argument("--address", help="<host>:<port> to connect to, such as the local port of a port-forward")
    described.add_argument("--ca", required=True, help="the PEM file of the authority of the service")
    described.add_argument("--issuer", required=True, help="the URL of the issuer that signs you in")
    described.add_argument("--client-id", required=True, help="the client of the issuer for this command")
    described.add_argument("sandbox", help="the id of the agent sandbox")
    return described


def end_warning(client, sandbox, token, say):
    try:
        warning = access.marked(client, sandbox, token).get("endWarning")
    except access.Refused as refused:
        say("The end warning of the agent sandbox %s could not be read: %s" % (sandbox, refused))
        return
    if warning:
        say("The agent sandbox %s %s." % (sandbox, warning))


def main(argv, keys=0, screen=1, say=say, wait=time.sleep):
    options = parser().parse_args(argv)
    if not os.isatty(keys):
        sys.exit("This command opens a terminal, so run it in a terminal, with no pipe on its input.")
    try:
        client = access.service(options.service, options.ca, options.address)
        token = access.sign_in(access.issuer(options.issuer), options.client_id, say, wait)
        access.marked(client, options.sandbox, token)
        say("The agent sandbox %s has the mark for sign-in. Opening its terminal." % options.sandbox)
        warn = functools.partial(end_warning, client, options.sandbox, token, say)
        terminal.session(client, options.sandbox, token, keys, screen, say, time.monotonic, warn)
    except access.Refused as refused:
        sys.exit(str(refused))
    except KeyboardInterrupt:
        sys.exit("The command was stopped.")
    say("The terminal ended. Run the same command to open the terminal of this agent sandbox again.")


if __name__ == "__main__":
    main(sys.argv[1:])
