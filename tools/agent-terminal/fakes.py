import json
import os
import ssl
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"]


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


class Fake:
    def __init__(self, context):
        self.answers = {}
        self.requests = []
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

            do_GET = serve
            do_POST = serve

        class Server(ThreadingHTTPServer):
            def handle_error(self, request, client_address):
                pass

        self.server = Server(("127.0.0.1", 0), Handler)
        self.server.socket = context.wrap_socket(self.server.socket, server_side=True)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()
