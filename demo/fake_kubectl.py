import base64
import json
import os
import pathlib
import re
import ssl
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request


def main(arguments):
    kubeconfig, namespace, rest = None, "default", []
    index = 0
    while index < len(arguments):
        argument = arguments[index]
        if argument == "--":
            rest.extend(arguments[index:])
            break
        if argument.startswith("--kubeconfig="):
            kubeconfig = argument.split("=", 1)[1]
        elif argument == "-n":
            index += 1
            namespace = arguments[index]
        else:
            rest.append(argument)
        index += 1
    state = pathlib.Path(os.environ["FAKE_KUBECTL_STATE"]) if "FAKE_KUBECTL_STATE" in os.environ else None
    verb = rest[0]
    if os.environ.get("FAKE_KUBECTL_FAIL") == verb:
        sys.exit(f"FAKE KUBECTL: {verb} fails, as the test asked")

    def call(method, path):
        text = pathlib.Path(kubeconfig).read_text()
        server = re.search(r"server: (\S+)", text).group(1)
        authority = base64.b64decode(re.search(r"certificate-authority-data: (\S+)", text).group(1))
        bearer = re.search(r'token: "([^"]+)"', text).group(1)
        context = ssl.create_default_context(cadata=authority.decode())
        request = urllib.request.Request(server + path, method=method, headers={"Authorization": "Bearer " + bearer})
        opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context)
        )
        with opener.open(request) as answer:
            return json.load(answer)

    pods = f"/api/v1/namespaces/{namespace}/pods"

    def names(selector=None):
        query = "?" + urllib.parse.urlencode({"labelSelector": selector}) if selector else ""
        return [pod["metadata"]["name"] for pod in call("GET", pods + query)["items"]]

    if verb == "get" and rest[1] == "nodes":
        print("node/fake-node")
    elif verb == "get" and rest[1] == "runtimeclass":
        if not state.exists() or f"name: {rest[2]}" not in state.read_text():
            sys.exit(f'Error from server (NotFound): runtimeclasses "{rest[2]}" not found')
        print("runtimeclass.node.k8s.io/" + rest[2])
    elif verb == "get" and rest[1] == "pods":
        for name in names(rest[rest.index("-l") + 1] if "-l" in rest else None):
            print("pod/" + name)
    elif verb in ("create", "apply"):
        source = rest[rest.index("-f") + 1]
        manifest = sys.stdin.read() if source == "-" else pathlib.Path(source).read_text()
        with state.open("a") as log:
            log.write(manifest + "\n---\n")
        kind = re.search(r"^kind: (\S+)", manifest, re.M).group(1)
        name = re.search(r"^  name: (\S+)", manifest, re.M).group(1)
        print(f"{kind.lower()}/{name} {verb}d (FAKE KUBECTL)")
    elif verb in ("wait", "describe"):
        name = next(part for part in rest if part.startswith("pod/")).split("/", 1)[1]
        call("GET", f"{pods}/{name}")
        print(f"pod/{name} condition met (FAKE KUBECTL)")
    elif verb == "exec":
        call("GET", f"{pods}/{rest[1]}")
        command = rest[rest.index("--") + 1 :]
        print("FAKE KUBECTL: no sandbox exists here, the command runs on this host", flush=True)
        with tempfile.TemporaryDirectory() as folder:
            sys.exit(subprocess.run(command, cwd=folder).returncode)
    elif verb == "delete":
        for name in names(rest[rest.index("-l") + 1]):
            call("DELETE", f"{pods}/{name}")
            print(f'pod "{name}" deleted (FAKE KUBECTL)')
    else:
        sys.exit("FAKE KUBECTL: unknown call " + " ".join(rest))


try:
    main(sys.argv[1:])
except urllib.error.HTTPError as error:
    sys.exit(f"FAKE KUBECTL: the fake API answered {error.code}")
