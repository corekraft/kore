import json
import os
import tempfile
import unittest

from trial import made_up_token_trial as trial

HERE = os.path.dirname(os.path.abspath(__file__))


class GatewayHeaderTest(unittest.TestCase):
    def test_replaces_the_made_up_sandbox_value_and_keeps_the_other_headers(self):
        received = {
            "Authorization": "Bearer " + trial.SANDBOX_VALUE,
            "Anthropic-Version": "2023-06-01",
            "Host": "gateway:8080",
            "Content-Length": "12",
        }

        self.assertEqual(
            {"Authorization": "Bearer " + trial.GATEWAY_VALUE, "Anthropic-Version": "2023-06-01"},
            trial.forwarded_headers(received),
        )

    def test_sets_the_header_even_when_the_sandbox_sent_none(self):
        self.assertEqual(
            {"Authorization": "Bearer " + trial.GATEWAY_VALUE},
            trial.forwarded_headers({}),
        )

    def test_names_which_made_up_value_a_call_carried_and_never_the_value(self):
        self.assertEqual("sandbox", trial.carried_value({"Authorization": "Bearer " + trial.SANDBOX_VALUE}))
        self.assertEqual("gateway", trial.carried_value({"Authorization": "Bearer " + trial.GATEWAY_VALUE}))
        self.assertEqual("none", trial.carried_value({}))
        self.assertEqual("other", trial.carried_value({"Authorization": "Bearer something-else"}))


class StandInTest(unittest.TestCase):
    def test_answers_a_streamed_message_with_one_text_block_and_a_stop(self):
        status, kind, body = trial.reply("POST", "/v1/messages", b'{"stream": true}')
        events = body.decode()

        self.assertEqual((200, "text/event-stream"), (status, kind))
        self.assertIn("event: content_block_delta", events)
        self.assertIn('"text": "ok"', events)
        self.assertTrue(events.endswith("event: message_stop\ndata: {\"type\": \"message_stop\"}\n\n"))

    def test_answers_every_other_address_with_a_not_found_error_that_names_the_stand_in(self):
        status, kind, body = trial.reply("GET", "/v1/models", b"")

        self.assertEqual((404, "application/json"), (status, kind))
        self.assertIn("The trial stand-in serves only /v1/messages.", json.loads(body)["error"]["message"])

    def test_refuses_the_count_of_tokens_since_the_stand_in_serves_only_messages(self):
        status, _, _ = trial.reply("POST", "/v1/messages/count_tokens", b"{}")

        self.assertEqual(404, status)


class TrialNetworkTest(unittest.TestCase):
    def test_creates_the_trial_network_without_a_route_to_the_internet(self):
        calls = []

        def docker(*args):
            calls.append(args)
            return trial.Done(0, "net-id\n", "")

        self.assertEqual("net-id", trial.create_network(docker, "kore-trial-net"))
        self.assertEqual([("network", "create", "--internal", "kore-trial-net")], calls)

    def test_names_the_docker_step_that_failed_and_what_to_run_next(self):
        def docker(*args):
            return trial.Done(1, "", "Cannot connect to the Docker daemon")

        with self.assertRaises(trial.TrialError) as failed:
            trial.create_network(docker, "kore-trial-net")

        self.assertIn("network create", str(failed.exception))
        self.assertIn("Run `docker info`", str(failed.exception))


class CleanupTest(unittest.TestCase):
    def test_removes_each_container_the_trial_started_by_its_id_last_one_first(self):
        calls = []

        def docker(*args):
            calls.append(args)
            return trial.Done(0, "", "")

        trial.remove_containers(docker, ["sandbox-id", "gateway-id"])

        self.assertEqual([("rm", "-f", "gateway-id"), ("rm", "-f", "sandbox-id")], calls)


class ManagedSettingsVariantTest(unittest.TestCase):
    def shipped(self):
        with open(os.path.join(HERE, "..", "managed-settings.json")) as file:
            return json.load(file)

    def test_points_the_trial_copy_at_the_gateway_and_keeps_the_other_settings(self):
        shipped = self.shipped()

        variant = json.loads(trial.managed_settings_variant(json.dumps(shipped), gateway_base_url=True, forced_login=True))

        shipped["env"]["ANTHROPIC_BASE_URL"] = trial.GATEWAY_URL
        self.assertEqual(shipped, variant)

    def test_drops_the_forced_sign_in_only_in_the_trial_copy_that_says_so(self):
        shipped = self.shipped()

        variant = json.loads(trial.managed_settings_variant(json.dumps(shipped), gateway_base_url=False, forced_login=False))

        self.assertNotIn("forceLoginMethod", variant)
        self.assertEqual(shipped["env"], variant["env"])


class FakeDocker:
    def __init__(self, claude_fails):
        self.calls = []
        self.claude_fails = claude_fails
        self.made = 0

    def __call__(self, *args):
        self.calls.append(args)
        if args[:2] == ("network", "create"):
            return trial.Done(0, "net-1\n", "")
        if args[0] == "run":
            self.made += 1
            return trial.Done(0, "container-%d\n" % self.made, "")
        if args[0] == "wait":
            return trial.Done(0, "0\n", "")
        if args[0] == "exec" and self.claude_fails and args[2] == "claude":
            return trial.Done(1, "", "claude: cannot start")
        return trial.Done(0, "", "")


class RunTrialTest(unittest.TestCase):
    def test_removes_every_container_and_the_network_it_started_when_claude_code_does_not_start(self):
        docker = FakeDocker(claude_fails=True)

        with tempfile.TemporaryDirectory() as scratch:
            result = trial.run_trial(docker, scratch)

        started = ["container-%d" % number for number in range(1, docker.made + 1)]
        removed = [call[2] for call in docker.calls if call[:2] == ("rm", "-f")]
        self.assertEqual(sorted(started), sorted(removed))
        self.assertIn(("network", "rm", "net-1"), docker.calls)
        self.assertFalse(result["variants"]["shipped"]["steps"]["starts"])
        self.assertFalse(result["works"])


class VerdictTest(unittest.TestCase):
    def test_names_the_first_step_that_failed(self):
        self.assertEqual(
            {"works": False, "failed_step": "answers"},
            trial.verdict({"starts": True, "answers": False, "survives_restart": False}),
        )

    def test_works_only_when_it_starts_answers_and_survives_a_restart(self):
        self.assertEqual(
            {"works": True, "failed_step": None},
            trial.verdict({"starts": True, "answers": True, "survives_restart": True}),
        )


if __name__ == "__main__":
    unittest.main()
