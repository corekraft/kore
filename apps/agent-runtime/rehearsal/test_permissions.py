import os
import re
import tomllib
import unittest

import permissions

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")


class ListTest(unittest.TestCase):
    def setUp(self):
        self.rules = permissions.rules(permissions.LIST)

    def test_permits_edits_in_the_work_folder_and_named_commands_and_nothing_wider(self):
        self.assertEqual({"allow", "deny"}, set(self.rules))
        self.assertIn("Edit(./**)", self.rules["allow"])
        for rule in self.rules["allow"]:
            self.assertRegex(rule, r"^(Edit\(\./\*\*\)|Bash\(mise run [a-z-]+( \*)?\))$")

    def test_denies_a_read_of_the_place_of_the_sign_in(self):
        self.assertEqual(["Read(~/.claude/**)", "Read(~/.claude.json)"], self.rules["deny"])

    def test_names_only_commands_that_the_repository_has(self):
        with open(os.path.join(ROOT, ".mise.toml"), "rb") as file:
            tasks = tomllib.load(file)["tasks"]
        named = [re.match(r"Bash\(mise run ([a-z-]+)", rule) for rule in self.rules["allow"]]

        for name in [match[1] for match in named if match]:
            self.assertIn(name, tasks)


if __name__ == "__main__":
    unittest.main()
