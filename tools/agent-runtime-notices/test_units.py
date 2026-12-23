import configparser
import json
import os
import tempfile
import unittest

import notices

UNITS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "units")
SERVICE = "agent-runtime-notices.service"
WATCHDOG = "agent-runtime-notices-watchdog.service"
TIMER = "agent-runtime-notices-watchdog.timer"


def unit(name):
    parsed = configparser.ConfigParser(interpolation=None)
    parsed.optionxform = str
    with open(os.path.join(UNITS, name), encoding="utf-8") as text:
        parsed.read_file(text)
    return parsed


class UnitTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.states = directory.name
        os.mkdir(os.path.join(self.states, "agent-runtime-notices"))
        self.environment = {
            "NOTICES_SCRIPT": "notices.py",
            "NOTICES_LIST": "list-it now",
            "NOTICES_INBOX": os.path.join(directory.name, "inbox.md"),
        }
        self.ran = []

    def run_command(self, command, **_):
        self.ran.append(command)
        listed = {"sandboxes": [], "notices": [{"id": "1", "sandboxId": "sbx-1", "message": "Act."}], "ended": []}
        answer = json.dumps(listed) if command[0] == "list-it" else ""
        return notices.subprocess.CompletedProcess(command, 0, answer, "")

    def arguments(self, name):
        words = unit(name)["Service"]["ExecStart"].split()
        self.assertEqual(["/usr/bin/env", "python3", "${NOTICES_SCRIPT}"], words[:3])
        return [
            self.environment[word[2:-1]] if word.startswith("${") else word.replace("%S", self.states)
            for word in words[3:]
        ]

    def test_the_service_reads_the_list_command_of_its_environment_file_each_5_minutes(self):
        arguments = self.arguments(SERVICE)

        self.assertEqual(["--every", "300"], arguments[-2:])
        self.assertEqual(0, notices.main(arguments[:-2], run=self.run_command))
        self.assertEqual(["list-it", "now"], self.ran[0])
        with open(self.environment["NOTICES_INBOX"], encoding="utf-8") as inbox:
            self.assertIn("agent sandbox sbx-1: Act.", inbox.read())

    def test_the_watchdog_runs_each_5_minutes_on_the_state_of_the_service(self):
        service = self.arguments(SERVICE)
        state = service[service.index("--state") + 1]

        self.assertEqual(["--watchdog", "--state", state], self.arguments(WATCHDOG))
        self.assertEqual("5min", unit(TIMER)["Timer"]["OnUnitActiveSec"])

    def test_each_service_takes_its_values_from_the_environment_file_and_keeps_its_state_directory(self):
        for name in [SERVICE, WATCHDOG]:
            service = unit(name)["Service"]

            self.assertEqual("%h/.config/agent-runtime-notices/env", service["EnvironmentFile"])
            self.assertEqual("agent-runtime-notices", service["StateDirectory"])
            self.assertNotIn("Environment", service)


if __name__ == "__main__":
    unittest.main()
