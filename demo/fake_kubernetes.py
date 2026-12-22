import json
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

pods = {}
lock = threading.Lock()


def merge(target, patch):
    for key, value in patch.items():
        if value is None:
            target.pop(key, None)
        elif isinstance(value, dict):
            merge(target.setdefault(key, {}), value)
        else:
            target[key] = value


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def body(self):
        if "chunked" in self.headers.get("Transfer-Encoding", "").lower():
            data = b""
            while True:
                size = int(self.rfile.readline().split(b";")[0].strip(), 16)
                if size == 0:
                    self.rfile.readline()
                    break
                data += self.rfile.read(size)
                self.rfile.readline()
        else:
            data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        return json.loads(data) if data else {}

    def answer(self, status, value):
        data = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def target(self):
        url = urllib.parse.urlparse(self.path)
        parts = url.path.split("/pods", 1)
        name = parts[1].strip("/") if len(parts) == 2 else ""
        return name, urllib.parse.parse_qs(url.query)

    def missing(self, name):
        self.answer(404, {"message": f'pods "{name}" not found'})

    def do_GET(self):
        name, query = self.target()
        with lock:
            if name:
                return self.answer(200, pods[name]) if name in pods else self.missing(name)
            items = list(pods.values())
            for selector in query.get("labelSelector", []):
                key, value = selector.split("=", 1)
                items = [pod for pod in items if pod["metadata"]["labels"].get(key) == value]
            self.answer(200, {"items": items})

    def do_POST(self):
        name, _ = self.target()
        sent = self.body()
        with lock:
            if name.endswith("/end"):
                pod = pods.get(name[: -len("/end")])
                if pod is None:
                    return self.missing(name)
                state = {"terminated": {"exitCode": 0, "reason": "Completed"}}
                pod["status"] = {"phase": "Running", "containerStatuses": [{"name": "sandbox", "state": state}]}
                return self.answer(200, pod)
            created = sent["metadata"]["name"]
            if created in pods:
                return self.answer(409, {"message": "AlreadyExists"})
            pods[created] = sent
            self.answer(201, sent)

    def do_PATCH(self):
        name, _ = self.target()
        sent = self.body()
        with lock:
            if name not in pods:
                return self.missing(name)
            merge(pods[name], sent)
            self.answer(200, pods[name])

    def do_DELETE(self):
        name, _ = self.target()
        with lock:
            if name not in pods:
                return self.missing(name)
            self.answer(200, pods.pop(name))


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
