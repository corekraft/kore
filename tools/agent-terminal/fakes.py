import json
import os
import ssl
import struct
import subprocess
import sys
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "apps", "agent-runtime", "image"))

import ws

KEY = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"]
CUT_ERRORS = (ConnectionError,)


def openssl(*arguments):
    subprocess.run(["openssl", *arguments], check=True, capture_output=True)


class Authority:
    def __init__(self, directory, name):
        self.directory = directory
        self.ca = os.path.join(directory, name + ".pem")
        self.key = os.path.join(directory, name + ".key")
        usage = ["-addext", "keyUsage=critical,keyCertSign"]
        openssl("req", "-x509", *KEY, "-keyout", self.key, "-out", self.ca, "-days", "1", "-subj", "/CN=" + name, *usage)

    def server_context(self, host):
        base = os.path.join(self.directory, "server-" + host)
        key, request, certificate, extensions = (base + suffix for suffix in (".key", ".csr", ".pem", ".ext"))
        openssl("req", *KEY, "-keyout", key, "-out", request, "-subj", "/CN=" + host)
        with open(extensions, "w") as file:
            file.write("subjectAltName=DNS:%s\nauthorityKeyIdentifier=keyid\nsubjectKeyIdentifier=hash\n" % host)
        signed = ["-CA", self.ca, "-CAkey", self.key, "-CAcreateserial", "-days", "1", "-extfile", extensions]
        openssl("x509", "-req", "-in", request, "-out", certificate, *signed)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(certificate, key)
        return context


def frame(reader):
    head = reader.read(2)
    if len(head) < 2:
        return None, b""
    size = head[1] & 0x7F
    if size == 126:
        size = struct.unpack("!H", reader.read(2))[0]
    mask = reader.read(4) if head[1] & 0x80 else bytes(4)
    return head[0] & 0x0F, ws.apply(mask, reader.read(size))


class Fake:
    def __init__(self, context):
        self.answers = {}
        self.requests = []
        self.terminals = []
        self.errors = []
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                pass

            def serve(self):
                body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
                fake.requests.append((self.command, self.path, dict(self.headers), body))
                queued = fake.answers.get(self.path, [(404, {"code": "SANDBOX_NOT_FOUND"})])
                status, answer = queued.pop(0) if len(queued) > 1 else queued[0]
                data = json.dumps(answer).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def upgrade(self):
                fake.requests.append((self.command, self.path, dict(self.headers), ""))
                relay = fake.terminals.pop(0)
                self.send_response(101)
                self.send_header("Upgrade", "websocket")
                self.send_header("Connection", "Upgrade")
                self.send_header("Sec-WebSocket-Accept", ws.accept_key(self.headers["Sec-WebSocket-Key"]))
                self.end_headers()
                self.wfile.flush()
                self.close_connection = True
                relay(ws.Connection(self.rfile, self.connection.sendall, masks=False), self.rfile)

            def do_GET(self):
                if self.headers.get("Upgrade") == "websocket" and fake.terminals:
                    return self.upgrade()
                return self.serve()
            do_POST = serve

        class Server(ThreadingHTTPServer):
            def handle_error(self, request, client_address):
                error = sys.exc_info()[1]
                if not isinstance(error, CUT_ERRORS):
                    fake.errors.append(error)

        self.server = Server(("127.0.0.1", 0), Handler)
        self.server.socket = context.wrap_socket(self.server.socket, server_side=True)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()
        failed, self.errors = self.errors, []
        if failed:
            raise AssertionError("\n".join(report(error) for error in failed))


def report(error):
    trace = "".join(traceback.format_exception(error))
    return (
        "A relay of the test fake raised an error that is not a cut connection.\n%s"
        "Fix the relay so that it ends the connection on purpose, or raise a ConnectionError for a cut." % trace
    )


REALM = "/realms/platform"
DISCOVERY = REALM + "/.well-known/openid-configuration"
DEVICE = REALM + "/protocol/openid-connect/auth/device"
EXCHANGE = REALM + "/protocol/openid-connect/token"
CODE = "-".join(("made", "up", "device"))


def play_device_flow(issuer, token):
    base = "https://localhost:%d" % issuer.port
    issuer.answers[DISCOVERY] = [
        (200, {"device_authorization_endpoint": base + DEVICE, "token_endpoint": base + EXCHANGE})
    ]
    issuer.answers[DEVICE] = [
        (
            200,
            {
                "device_code": CODE,
                "user_code": "WXYZ",
                "verification_uri": "https://id.test/device",
                "expires_in": 600,
                "interval": 5,
            },
        )
    ]
    issuer.answers[EXCHANGE] = [(200, {"access_token": token})]
