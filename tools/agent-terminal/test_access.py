import contextlib
import io
import sys
import tempfile
import unittest

import access
from fakes import Authority, Fake

TOKEN = "-".join(("made", "up", "access"))
SANDBOX = "/api/v1/agent-sandboxes/sbx-1"

watched = None


def watch(event, arguments):
    if watched is None:
        return
    if event == "subprocess.Popen" or event.startswith("os.exec") or event == "os.system":
        watched.append(event)
    if event == "open" and isinstance(arguments[1], str) and set(arguments[1]) & set("wax+"):
        watched.append("write " + str(arguments[0]))


sys.addaudithook(watch)


class AccessTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.internal = Authority(cls.directory.name, "internal-ca")
        cls.public = Authority(cls.directory.name, "public-ca")
        cls.service_context = cls.internal.server_context("agents.test")

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    def setUp(self):
        self.service = Fake(self.service_context)
        self.addCleanup(self.service.close)
        self.service.answers[SANDBOX] = [(200, {"id": "sbx-1", "signIn": True})]

    def reach_service(self, name="agents.test", ca=None):
        url = "https://%s:%d" % (name, self.service.port)
        return access.service(url, ca or self.internal.ca, "127.0.0.1:%d" % self.service.port)

    def test_reaches_the_service_at_the_address_under_the_name_of_its_url(self):
        view = access.marked(self.reach_service(), "sbx-1", TOKEN)

        self.assertEqual("sbx-1", view["id"])
        headers = self.service.requests[0][2]
        self.assertEqual("agents.test:%d" % self.service.port, headers["Host"])
        self.assertEqual("Bearer " + TOKEN, headers["Authorization"])

    def test_refuses_a_certificate_of_a_different_ca_and_a_wrong_host_name_and_sends_nothing(self):
        for client, why in (
            (self.reach_service(ca=self.public.ca), "unable to get local issuer certificate"),
            (self.reach_service(name="other.test"), "Hostname mismatch"),
        ):
            with self.assertRaises(access.Refused) as refused:
                access.marked(client, "sbx-1", TOKEN)
            self.assertIn(why, str(refused.exception))

        self.assertEqual([], self.service.requests)

    def test_refuses_an_address_that_is_not_https(self):
        with self.assertRaises(access.Refused) as refused:
            access.service("http://agents.test", self.internal.ca)

        self.assertIn("Send https://", str(refused.exception))

    def test_opens_only_a_sandbox_that_has_the_mark_for_sign_in(self):
        self.service.answers[SANDBOX] = [(200, {"id": "sbx-1", "signIn": False})]

        with self.assertRaises(access.Refused) as refused:
            access.marked(self.reach_service(), "sbx-1", TOKEN)

        self.assertEqual(
            "The agent sandbox sbx-1 has no mark for sign-in, so this command does not open it. "
            "Start an agent sandbox with signIn true and use its id.",
            str(refused.exception),
        )

    def test_says_that_a_service_with_no_mark_at_all_cannot_be_used_yet(self):
        self.service.answers[SANDBOX] = [(200, {"id": "sbx-1"})]

        with self.assertRaises(access.Refused) as refused:
            access.marked(self.reach_service(), "sbx-1", TOKEN)

        self.assertEqual(
            "The service does not know the mark for sign-in yet, so this command can open no agent sandbox. "
            "Ask the owner of agent-runtime to update the service.",
            str(refused.exception),
        )

    def test_says_what_the_service_answered_when_it_gives_no_sandbox(self):
        with self.assertRaises(access.Refused) as refused:
            access.marked(self.reach_service(), "sbx-9", TOKEN)

        self.assertIn("404 SANDBOX_NOT_FOUND", str(refused.exception))

    def test_refuses_a_port_that_no_computer_has_and_says_what_to_send(self):
        for url in ("https://agents.test:abc", "https://agents.test:99999"):
            with self.assertRaises(access.Refused) as refused:
                access.service(url, self.internal.ca)
            self.assertIn("Send https://<host>[:<port>].", str(refused.exception))
        with self.assertRaises(access.Refused) as refused:
            access.service("https://agents.test", self.internal.ca, "127.0.0.1:99999")
        self.assertIn("Send --address <host>:<port>.", str(refused.exception))

    def test_gives_the_message_of_the_service_in_place_of_its_own_remedy(self):
        self.service.answers[SANDBOX] = [(403, {"code": "MADE_UP", "message": "Sign in as the named person."})]

        with self.assertRaises(access.Refused) as refused:
            access.marked(self.reach_service(), "sbx-1", TOKEN)

        self.assertEqual(
            "The service answered 403 MADE_UP for the agent sandbox sbx-1. Sign in as the named person.",
            str(refused.exception),
        )

    def test_names_a_remedy_that_fits_the_answer_when_the_service_gives_no_message(self):
        for status, remedy in (
            (401, "Run the command again to sign in again."),
            (404, "Check the id and run the command again."),
            (503, "Read the log of agent-runtime, then run the command again."),
        ):
            self.service.answers[SANDBOX] = [(status, {"code": "MADE_UP"})]
            with self.assertRaises(access.Refused) as refused:
                access.marked(self.reach_service(), "sbx-1", TOKEN)
            self.assertEqual(
                "The service answered %d MADE_UP for the agent sandbox sbx-1. %s" % (status, remedy),
                str(refused.exception),
            )

    def test_refuses_an_answer_that_is_no_agent_sandbox_and_says_what_to_check(self):
        self.service.answers[SANDBOX] = [(200, "<html>")]
        client = self.reach_service()

        with self.assertRaises(access.Refused) as refused:
            access.marked(client, "sbx-1", TOKEN)

        self.assertEqual(
            "The answer of %s is not an agent sandbox. Check --service and --address." % client.url,
            str(refused.exception),
        )

    def test_writes_no_file_and_starts_no_program_so_it_changes_no_trust_store_and_no_hosts_file(self):
        global watched
        output = io.StringIO()
        watched = []
        try:
            with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                access.marked(self.reach_service(), "sbx-1", TOKEN)
        finally:
            seen, watched = watched, None

        self.assertEqual([], seen)
        self.assertNotIn(TOKEN, output.getvalue())


if __name__ == "__main__":
    unittest.main()
