import http.client
import json
import socket
import ssl
import urllib.parse

DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"
INTERVAL_SECONDS = 5
SLOWER_SECONDS = 5
ANSWER_SECONDS = 60
SERVICE_HINT = "Check the address, the port-forward and the CA file."
ISSUER_HINT = "Check --issuer and your network. The CA file is not used for the issuer."


class Refused(Exception):
    pass


class Unread(Refused):
    pass


REMEDIES = {
    401: "Run the command again and confirm the sign-in in the browser.",
    403: "Check that you signed in as the person that agent-runtime names.",
    404: "Check the id and run the command again.",
}
SERVICE_REMEDY = "Read the log of agent-runtime, then run the command again."


def remedy(status, view):
    message = view.get("message")
    if status == 401 and message is not None:
        return "%s The service said: %s" % (REMEDIES[status], message)
    return REMEDIES.get(status, SERVICE_REMEDY) if message is None else message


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

    def endpoint(self, metadata, name):
        url = str(metadata.get(name))
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "https" or parts.netloc != self.netloc:
            raise Refused("The issuer names %s, which is not on the issuer %s. Check --issuer." % (url, self.url))
        return parts.path

    def form(self, path, **fields):
        headers = {"Content-Type": "application/x-www-form-urlencoded"}
        return self.request("POST", path, headers, urllib.parse.urlencode(fields))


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


def issuer(url):
    return Client(url, ssl.create_default_context(), ISSUER_HINT)


def sign_in(client, client_id, show, wait):
    status, metadata = client.request("GET", client.path + "/.well-known/openid-configuration", {})
    if status != 200:
        raise Refused("%s gave no discovery document: %d. Check --issuer." % (client.url, status))
    device = client.endpoint(metadata, "device_authorization_endpoint")
    exchange = client.endpoint(metadata, "token_endpoint")
    status, started = client.form(device, client_id=client_id, scope="openid")
    if status != 200:
        raise Refused(
            "The issuer did not start the sign-in: %d %s. Check --issuer and --client-id."
            % (status, started.get("error"))
        )
    show("Open %s and enter the code %s\n" % (started["verification_uri"], started["user_code"]))
    interval = started.get("interval", INTERVAL_SECONDS)
    while True:
        wait(interval)
        status, answer = client.form(
            exchange, grant_type=DEVICE_GRANT, device_code=started["device_code"], client_id=client_id
        )
        if status == 200:
            return answer["access_token"]
        error = answer.get("error")
        if error == "slow_down":
            interval += SLOWER_SECONDS
        elif error != "authorization_pending":
            raise Refused(
                "The sign-in did not finish: %d %s. Run the command again." % (status, error or "with no error code")
            )


def marked(client, sandbox, token):
    path = client.path + "/api/v1/agent-sandboxes/" + urllib.parse.quote(sandbox, safe="")
    try:
        status, view = client.request("GET", path, {"Authorization": "Bearer " + token})
    except Refused as failure:
        raise Unread(str(failure)) from None
    if status != 200:
        raise Unread(
            "The service answered %d %s for the agent sandbox %s. %s"
            % (status, view.get("code"), sandbox, remedy(status, view))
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
