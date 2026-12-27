import argparse
import contextlib
import functools
import json
import os
import signal
import subprocess
import sys
import time

import access
import terminal

HC_SECONDS = 2
HC_FAILURES = (OSError, subprocess.SubprocessError, ValueError, AttributeError)
NOT_SET = "hc did not set the label of this terminal, so hc ls does not name the agent sandbox."
NOT_PUT_BACK = "hc did not put back the label where of this terminal. It can still name the agent sandbox."


class Stopped(BaseException):
    pass


def say(message):
    print(message, file=sys.stderr, flush=True)


def hc(*arguments):
    return subprocess.run(
        ["hc", *arguments], stdin=subprocess.DEVNULL, capture_output=True, timeout=HC_SECONDS, check=True
    ).stdout


def where(terminal_id):
    return (json.loads(hc("get", terminal_id)).get("labels") or {}).get("where", "")


def set_where(terminal_id, text):
    hc("label", terminal_id, "where=" + text)


@contextlib.contextmanager
def labelled(terminal_id, text, say):
    if not terminal_id:
        yield
        return
    received = []

    def stop(number, frame):
        received.append(number)
        raise Stopped

    stopping = [number for number in (signal.SIGTERM, signal.SIGHUP) if signal.getsignal(number) == signal.SIG_DFL]
    for number in stopping:
        signal.signal(number, stop)
    previous, named = None, False
    try:
        try:
            previous = where(terminal_id)
            set_where(terminal_id, text)
            named = True
        except HC_FAILURES:
            say(NOT_SET)
        yield
    finally:
        ignored = (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)
        before = {number: signal.signal(number, signal.SIG_IGN) for number in ignored}
        try:
            if previous is not None:
                set_where(terminal_id, previous)
        except HC_FAILURES:
            if named:
                with contextlib.suppress(OSError):
                    say(NOT_PUT_BACK)
        finally:
            for number, handler in before.items():
                signal.signal(number, handler)
            for number in stopping:
                signal.signal(number, signal.SIG_DFL)
            if received:
                signal.raise_signal(received[0])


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
    described.add_argument("--ticket", type=int, help="the number of the ticket, for the label of this hc terminal")
    described.add_argument("sandbox", help="the id of the agent sandbox")
    return described


def end_warning(client, sandbox, token, say):
    try:
        warning = access.marked(client, sandbox, token).get("endWarning")
    except access.Unread as unread:
        say("The end warning of the agent sandbox %s could not be read: %s" % (sandbox, unread))
        return
    if warning:
        say("The agent sandbox %s %s." % (sandbox, warning))


def main(argv, keys=0, screen=1, say=say, wait=time.sleep):
    options = parser().parse_args(argv)
    if not os.isatty(keys):
        sys.exit("This command opens a terminal, so run it in a terminal, with no pipe on its input.")
    text = "sandbox " + options.sandbox[:8]
    if options.ticket is not None:
        text += " ticket %d" % options.ticket
    try:
        with labelled(os.environ.get("HC_TERMINAL_ID"), text, say):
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
