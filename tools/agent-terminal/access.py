import http.client
import json
import socket
import ssl
import urllib.parse

ANSWER_SECONDS = 60
SERVICE_HINT = "Check the address, the port-forward and the CA file."


class Refused(Exception):
    pass


REMEDIES = {
    401: "Run the command again to sign in again.",
    403: "Check that you signed in as the person that agent-runtime names.",
    404: "Check the id and run the command again.",
}
SERVICE_REMEDY = "Read the log of agent-runtime, then run the command again."


class Client:
    def __init__(self, url, context, hint, address=None):
        unusable = "This command cannot use %s. Send https://<host>[:<port>]." % url
        try:
            parts = urllib.parse.urlsplit(url)
            port = parts.port or 443
        except ValueError:
            raise Refused(unusable) from None
        if parts.scheme != "https" or not parts.hostname:
            raise Refused(unusable)
        self.url = url
        self.host = parts.hostname
        self.port = port
        self.netloc = parts.netloc
        self.path = parts.path.rstrip("/")
        self.address = address or (self.host, self.port)
        self.context = context
        self.hint = hint

    def open(self):
        try:
            raw = socket.create_connection(self.address, timeout=ANSWER_SECONDS)
            try:
                return self.context.wrap_socket(raw, server_hostname=self.host)
            except OSError:
                raw.close()
                raise
        except OSError as failure:
            raise Refused(
                "No checked connection to %s at %s:%d: %s. %s"
                % (self.host, self.address[0], self.address[1], failure, self.hint)
            ) from None

    def request(self, method, path, headers, body=None):
        connection = http.client.HTTPSConnection(self.host, self.port, context=self.context)
        connection.sock = self.open()
        try:
            connection.request(method, path, body, headers)
            answer = connection.getresponse()
            return answer.status, json_object(answer.read())
        except (OSError, http.client.HTTPException) as failure:
            raise Refused("%s did not answer %s %s: %s. Run the command again." % (self.host, method, path, failure))
        finally:
            connection.close()


def json_object(data):
    try:
        value = json.loads(data)
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def service(url, ca, address=None):
    try:
        context = ssl.create_default_context(cafile=ca)
    except OSError as failure:
        raise Refused("Cannot read the CA file %s: %s. Give --ca the PEM file of the authority." % (ca, failure))
    return Client(url, context, SERVICE_HINT, host_and_port(address) if address else None)


def host_and_port(address):
    host, _, port = address.rpartition(":")
    if not host or not port.isdigit() or int(port) > 65535:
        raise Refused("This command cannot use the address %s. Send --address <host>:<port>." % address)
    return host, int(port)


def marked(client, sandbox, token):
    path = client.path + "/api/v1/agent-sandboxes/" + urllib.parse.quote(sandbox, safe="")
    status, view = client.request("GET", path, {"Authorization": "Bearer " + token})
    if status != 200:
        remedy = view.get("message", REMEDIES.get(status, SERVICE_REMEDY))
        raise Refused(
            "The service answered %d %s for the agent sandbox %s. %s" % (status, view.get("code"), sandbox, remedy)
        )
    if not view:
        raise Refused("The answer of %s is not an agent sandbox. Check --service and --address." % client.url)
    if "signIn" not in view:
        raise Refused(
            "The service does not know the mark for sign-in yet, so this command can open no agent sandbox. "
            "Ask the owner of agent-runtime to update the service."
        )
    if view.get("signIn") is not True:
        raise Refused(
            "The agent sandbox %s has no mark for sign-in, so this command does not open it. "
            "Start an agent sandbox with signIn true and use its id." % sandbox
        )
    return view
