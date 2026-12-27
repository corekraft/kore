import collections
import http.client
import json
import os
import subprocess
import sys
import tempfile
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
SHIPPED_SETTINGS = os.path.join(HERE, "..", "managed-settings.json")
MANAGED_PATH = "/etc/claude-code/managed-settings.json"
INSTALLER = "/usr/local/lib/kore/install_claude.py"
RELAY_COMMAND = 'CMD ["sh", "-c", "hc server start && exec python3 /usr/local/lib/kore/relay.py"]'
MOUNT = "/opt/trial"
PROMPT = "Reply with the word ok."
STEPS = ("starts", "answers", "survives_restart")
CARRIERS = ("authorization",)
DROPPED = ("host", "content-length", "connection", "accept-encoding")

SANDBOX_VALUE = "made-up-value-0001"
GATEWAY_VALUE = "made-up-value-0002"
GATEWAY_PORT = 8080
STAND_IN_PORT = 9090
GATEWAY_URL = "http://gateway:%d" % GATEWAY_PORT
IMAGE = "kore-trial/agent-sandbox:made-up-token-trial"
CLAUDE_IMAGE = "kore-trial/agent-sandbox:made-up-token-claude"

Done = collections.namedtuple("Done", "returncode stdout stderr")


class TrialError(Exception):
    pass


def forwarded_headers(received):
    kept = {name: value for name, value in received.items() if name.lower() not in DROPPED and name.lower() not in CARRIERS}
    kept["Authorization"] = "Bearer " + GATEWAY_VALUE
    return kept


def carried_value(received):
    value = {name.lower(): text for name, text in received.items()}.get("authorization", "")
    if value == "Bearer " + GATEWAY_VALUE:
        return "gateway"
    if value == "Bearer " + SANDBOX_VALUE:
        return "sandbox"
    if not value:
        return "none"
    return "other"


def message(text, stop):
    return {
        "id": "msg_trial",
        "type": "message",
        "role": "assistant",
        "model": "trial-stand-in",
        "content": [{"type": "text", "text": text}] if stop else [],
        "stop_reason": "end_turn" if stop else None,
        "stop_sequence": None,
        "usage": {"input_tokens": 1, "output_tokens": 1},
    }


def stream_events():
    events = [
        ("message_start", {"type": "message_start", "message": message("", False)}),
        ("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
        ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "ok"}}),
        ("content_block_stop", {"type": "content_block_stop", "index": 0}),
        ("message_delta", {"type": "message_delta", "delta": {"stop_reason": "end_turn", "stop_sequence": None}, "usage": {"output_tokens": 1}}),
        ("message_stop", {"type": "message_stop"}),
    ]
    return "".join("event: %s\ndata: %s\n\n" % (name, json.dumps(data)) for name, data in events).encode()


def reply(method, path, body):
    if method == "POST" and path.split("?")[0] == "/v1/messages":
        if json.loads(body or b"{}").get("stream"):
            return 200, "text/event-stream", stream_events()
        return 200, "application/json", json.dumps(message("ok", True)).encode()
    error = {"type": "error", "error": {"type": "not_found_error", "message": "The trial stand-in serves only /v1/messages."}}
    return 404, "application/json", json.dumps(error).encode()


def log(entry):
    print(json.dumps(entry, sort_keys=True), flush=True)


class StandIn(BaseHTTPRequestHandler):
    def serve(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        status, kind, data = reply(self.command, self.path, body)
        log({"role": "stand-in", "method": self.command, "path": self.path.split("?")[0], "carried": carried_value(self.headers), "status": status})
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = serve

    def log_message(self, *args):
        pass


class Gateway(BaseHTTPRequestHandler):
    def serve(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        headers = forwarded_headers(dict(self.headers.items()))
        if body:
            headers["Content-Length"] = str(len(body))
        link = http.client.HTTPConnection("localhost", STAND_IN_PORT, timeout=120)
        link.request(self.command, self.path, body=body or None, headers=headers)
        answer = link.getresponse()
        data = answer.read()
        log({"role": "gateway", "method": self.command, "path": self.path.split("?")[0], "replaced": "authorization", "status": answer.status})
        self.send_response(answer.status)
        self.send_header("Content-Type", answer.getheader("Content-Type", "application/json"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)

    do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = serve

    def log_message(self, *args):
        pass


def serve():
    stand_in = ThreadingHTTPServer(("0.0.0.0", STAND_IN_PORT), StandIn)
    threading.Thread(target=stand_in.serve_forever, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", GATEWAY_PORT), Gateway).serve_forever()


def managed_settings_variant(text, gateway_base_url, forced_login):
    settings = json.loads(text)
    if gateway_base_url:
        settings["env"]["ANTHROPIC_BASE_URL"] = GATEWAY_URL
    if not forced_login:
        del settings["forceLoginMethod"]
    return json.dumps(settings, indent=2) + "\n"


def failure_of(done, what):
    first = (done.stderr or done.stdout).strip().splitlines()[:1]
    return "%s failed with exit %d: %s" % (what, done.returncode, first[0] if first else "no output")


def create_network(docker, name):
    done = docker("network", "create", "--internal", name)
    if done.returncode != 0:
        raise TrialError(failure_of(done, "docker network create") + ". Run `docker info` to check that the daemon answers.")
    return done.stdout.strip()


def remove_containers(docker, ids):
    for container in reversed(ids):
        docker("rm", "-f", container)


def verdict(steps):
    failed = [name for name in STEPS if not steps.get(name)]
    return {"works": not failed, "failed_step": failed[0] if failed else None}


def docker_cli(*args):
    try:
        done = subprocess.run(["docker", *args], capture_output=True, text=True, timeout=300)
    except subprocess.TimeoutExpired:
        return Done(124, "", "docker %s did not finish in 300 seconds" % args[0])
    return Done(done.returncode, done.stdout, done.stderr)


def first_line(text):
    lines = text.strip().splitlines()
    return lines[0] if lines else "no output"


def start(docker, what, *args):
    done = docker("run", "-d", *args)
    if done.returncode != 0:
        raise TrialError(failure_of(done, "docker run of " + what) + ". Run `docker image ls` to check the image, then `docker info`.")
    return done.stdout.strip()


def install_claude(docker, started):
    installer = start(docker, "the installer of Claude Code", IMAGE, "python3", "-B", INSTALLER)
    started.append(installer)
    if docker("wait", installer).stdout.strip() != "0":
        raise TrialError("The installer of Claude Code did not finish. Run `docker logs %s` to read why, then run the trial again." % installer)
    docker("commit", "--change", RELAY_COMMAND, installer, CLAUDE_IMAGE)


def start_stand_in(docker, network, started):
    helper = start(
        docker,
        "the gateway and the stand-in",
        "--network", network,
        "--network-alias", "gateway",
        "--network-alias", "stand-in",
        "-v", "%s:%s:ro" % (HERE, MOUNT),
        IMAGE,
        "python3", "-B", MOUNT + "/made_up_token_trial.py", "serve",
    )
    started.append(helper)
    return helper


def stand_in_log(docker, helper):
    entries = []
    for line in docker("logs", helper).stdout.splitlines():
        try:
            entries.append(json.loads(line))
        except ValueError:
            continue
    return entries


def messages_from_gateway(docker, helper):
    return [
        entry
        for entry in stand_in_log(docker, helper)
        if entry.get("role") == "stand-in" and entry.get("path") == "/v1/messages" and entry.get("carried") == "gateway"
    ]


def claude(docker, container, *args):
    return docker("exec", container, "claude", *args)


def starts(docker, container):
    done = claude(docker, container, "--version")
    return done.returncode == 0, None if done.returncode == 0 else first_line(done.stderr or done.stdout)


def answers(docker, container, helper):
    seen = len(messages_from_gateway(docker, helper))
    done = claude(docker, container, "-p", PROMPT)
    if done.returncode != 0:
        return False, first_line(done.stderr or done.stdout)
    if "ok" not in done.stdout.lower() or len(messages_from_gateway(docker, helper)) <= seen:
        return False, "no answer of the stand-in reached Claude Code: " + first_line(done.stdout)
    return True, None


def run_variant(docker, network, helper, mounts):
    container = start(
        docker,
        "the sandbox image",
        "--network", network,
        "-e", "ANTHROPIC_BASE_URL=" + GATEWAY_URL,
        "-e", "ANTHROPIC_AUTH_TOKEN=" + SANDBOX_VALUE,
        *mounts,
        CLAUDE_IMAGE,
        "sleep", "infinity",
    )
    steps, failures = {}, {}
    try:
        steps["starts"], failures["starts"] = starts(docker, container)
        if steps["starts"]:
            steps["answers"], failures["answers"] = answers(docker, container, helper)
        restarted = docker("restart", container)
        if restarted.returncode != 0:
            steps["survives_restart"], failures["survives_restart"] = False, failure_of(restarted, "docker restart")
        else:
            again, why = starts(docker, container)
            if again:
                again, why = answers(docker, container, helper)
            steps["survives_restart"], failures["survives_restart"] = again, why
    finally:
        remove_containers(docker, [container])
    return {"steps": steps, "failures": {name: why for name, why in failures.items() if why}, "verdict": verdict(steps)}


VARIANTS = (
    ("shipped", False, True),
    ("gateway_base_url", True, True),
    ("no_forced_login", False, False),
    ("gateway_base_url_no_forced_login", True, False),
)


def run_trial(docker, scratch):
    started, networks, variants = [], [], {}
    try:
        network = create_network(docker, "kore-trial-" + uuid.uuid4().hex[:8])
        networks.append(network)
        install_claude(docker, started)
        helper = start_stand_in(docker, network, started)
        with open(SHIPPED_SETTINGS) as file:
            text = file.read()
        for name, gateway_base_url, forced_login in VARIANTS:
            mounts = []
            if (gateway_base_url, forced_login) != (False, True):
                path = os.path.join(scratch, name + ".json")
                with open(path, "w") as file:
                    file.write(managed_settings_variant(text, gateway_base_url, forced_login))
                mounts = ["-v", "%s:%s:ro" % (path, MANAGED_PATH)]
            variants[name] = run_variant(docker, network, helper, mounts)
        addresses = sorted({GATEWAY_URL + entry["path"] for entry in stand_in_log(docker, helper) if entry.get("role") == "gateway"})
    finally:
        remove_containers(docker, started)
        for net in networks:
            docker("network", "rm", net)
        docker("rmi", "-f", CLAUDE_IMAGE)
    return {"works": variants["shipped"]["verdict"]["works"], "variants": variants, "addresses": addresses, "header": "authorization"}


def main(argv):
    if argv[1:2] == ["serve"]:
        serve()
        return 0
    root = os.path.join(ROOT, ".kore", "report")
    os.makedirs(root, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as scratch:
        print(json.dumps(run_trial(docker_cli, scratch), indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
