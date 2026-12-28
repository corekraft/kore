import json
import os
import re
import shlex
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
MANAGED_SETTINGS = "/etc/claude-code/managed-settings.json"
MANAGED_SETTINGS_PATHS = re.compile(
    r"/etc/claude-code/managed-settings\.json|/etc/claude-code(?![/\w.-])|(?<![/\w.-])managed-settings\.json"
)
CLAUDE_OR_ACCEPTED_PROMPT = re.compile(
    r"claude-code|claude\.ai|\.claude\b|\.claude\.json|settings\.json|hasCompletedOnboarding|bypassPermissions"
    r"|skipDangerous|agent-writer",
    re.IGNORECASE,
)


class ImageTest(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(HERE, "Dockerfile")) as file:
            self.text = file.read()

    def test_starts_from_a_pinned_debian_and_from_no_image_of_kore(self):
        bases = re.findall(r"^FROM\s+(\S+)", self.text, re.MULTILINE)

        self.assertEqual("scratch", bases[0])
        self.assertEqual(2, len(bases))
        self.assertRegex(bases[1], r"^debian:[a-z-]+@sha256:[0-9a-f]{64}$")

    def test_holds_no_claude_code_and_no_file_that_accepts_a_prompt(self):
        found = [
            line
            for line in self.text.splitlines()
            if CLAUDE_OR_ACCEPTED_PROMPT.search(MANAGED_SETTINGS_PATHS.sub("", line))
        ]

        self.assertEqual([], found)

    def test_places_the_managed_settings_of_claude_code_where_only_root_changes_them(self):
        directory = "install -d -o root -g root -m 0755 %s;" % os.path.dirname(MANAGED_SETTINGS)
        copy = "COPY --chown=0:0 --chmod=0644 managed-settings.json %s\n" % MANAGED_SETTINGS

        self.assertIn(directory, self.text)
        self.assertIn(copy, self.text)
        self.assertLess(self.text.index(directory), self.text.index(copy))

    def test_claude_code_starts_in_auto_mode_with_the_managed_settings_of_the_image(self):
        with open(os.path.join(HERE, "managed-settings.json")) as file:
            settings = json.load(file)

        self.assertEqual(
            {
                "allowManagedHooksOnly": True,
                "allowManagedMcpServersOnly": True,
                "allowManagedPermissionRulesOnly": True,
                "allowedMcpServers": [],
                "disableClaudeAiConnectors": True,
                "forceLoginMethod": "claudeai",
                "enableArtifact": False,
                "env": {
                    "ANTHROPIC_BASE_URL": "https://api.anthropic.com",
                    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
                    "DISABLE_TELEMETRY": "1",
                },
                "model": "sonnet",
                "permissions": {
                    "defaultMode": "auto",
                    "disableBypassPermissionsMode": "disable",
                    "deny": ["Read(~/.claude/**)"],
                },
                "strictKnownMarketplaces": [],
            },
            settings,
        )

    def test_the_managed_settings_leave_auto_mode_enabled_and_bypass_mode_disabled(self):
        with open(os.path.join(HERE, "managed-settings.json")) as file:
            permissions = json.load(file)["permissions"]

        self.assertEqual("auto", permissions["defaultMode"])
        self.assertNotIn("disableAutoMode", permissions)
        self.assertEqual("disable", permissions["disableBypassPermissionsMode"])
        self.assertNotEqual("bypassPermissions", permissions["defaultMode"])

    def test_the_managed_settings_keep_the_deny_rule_for_the_settings_folder_of_claude_code(self):
        with open(os.path.join(HERE, "managed-settings.json")) as file:
            permissions = json.load(file)["permissions"]

        self.assertEqual(["Read(~/.claude/**)"], permissions["deny"])

    def test_sends_claude_code_to_the_model_host_and_closes_the_mcp_servers_and_plugins_of_the_user_and_project(self):
        with open(os.path.join(HERE, "managed-settings.json")) as file:
            settings = json.load(file)

        self.assertEqual("https://api.anthropic.com", settings["env"]["ANTHROPIC_BASE_URL"])
        self.assertIs(True, settings["allowManagedMcpServersOnly"])
        self.assertEqual([], settings["strictKnownMarketplaces"])

    def test_allows_no_mcp_server_of_any_settings_file_since_the_list_of_allowed_servers_is_empty(self):
        with open(os.path.join(HERE, "managed-settings.json")) as file:
            settings = json.load(file)

        self.assertEqual([], settings["allowedMcpServers"])

    def test_turns_the_updates_of_claude_code_off(self):
        settings = dict(re.findall(r"\b([A-Z_]+)=(\S+)", self.text))

        self.assertEqual("1", settings.get("DISABLE_AUTOUPDATER"))
        self.assertEqual("1", settings.get("DISABLE_UPDATES"))

    def test_copies_the_claude_input_module_that_the_relay_imports(self):
        copied = re.findall(r"^COPY (.+) /usr/local/lib/kore/", self.text, re.MULTILINE)

        self.assertIn("claude_input.py", copied[0].split())

    def steps(self):
        return [line for line in self.text.replace("\\\n", " ").splitlines() if line.startswith("RUN ")]

    def install_commands(self):
        [step] = [line for line in self.steps() if "apt-get" in line]
        return [command.strip() for command in step.split(";")]

    def apt_calls(self):
        return [command for command in self.install_commands() if command.startswith("apt-get ")]

    def test_reads_debian_from_three_signed_snapshot_sources_over_https(self):
        commands = self.install_commands()
        [signed] = [command for command in commands if command.startswith("signed=")]
        [write] = [command for command in commands if command.startswith("printf ")]
        with tempfile.TemporaryDirectory() as root:
            listed = os.path.join(root, "snapshot.list")
            script = "DEBIAN_SNAPSHOT=STAMP; %s; %s" % (signed, write.replace("/tmp/snapshot.list", shlex.quote(listed)))

            subprocess.run(["bash", "-c", script], check=True, timeout=30)

            with open(listed) as file:
                lines = file.read().splitlines()
        source = "deb [signed-by=/usr/share/keyrings/debian-archive-keyring.pgp check-valid-until=no] "
        archive = "https://snapshot.debian.org/archive/"
        self.assertEqual(
            [
                source + archive + "debian/STAMP trixie main",
                source + archive + "debian/STAMP trixie-updates main",
                source + archive + "debian-security/STAMP trixie-security main",
            ],
            lines,
        )
        self.assertRegex(self.text, r"(?m)^ARG DEBIAN_SNAPSHOT=\d{8}T\d{6}Z$")

    def test_turns_no_signature_or_transport_check_of_apt_off_and_names_no_version_of_a_package(self):
        for off in ("trusted=", "allow-unauthenticated", "Allow-Insecure", "Check-Valid-Until", "Verify-Peer", "Verify-Host", "http://"):
            self.assertNotIn(off, self.text)
        [install] = [command for command in self.apt_calls() if " install " in command]
        packages = install.split(" --yes ", 1)[1].split()

        self.assertIn("python3", packages)
        self.assertEqual([], [name for name in packages if "=" in name])

    def test_stops_the_build_when_one_index_of_the_snapshot_does_not_load(self):
        [update] = [command for command in self.apt_calls() if " update" in command]

        self.assertTrue(update.endswith("update --error-on=any"), update)

    def test_keeps_the_sources_of_the_base_image_in_the_finished_image(self):
        commands = self.install_commands()
        [options] = [command for command in commands if command.startswith("snapshot=(")]
        for option in ("Dir::Etc::SourceList=/tmp/snapshot.list", "Dir::Etc::SourceParts=-", "Acquire::Retries=3"):
            self.assertIn("-o " + option, options)
        for call in self.apt_calls():
            self.assertIn('"${snapshot[@]}"', call)
        [remove] = [command for command in commands if command.startswith("rm -rf /var/lib/apt/lists/*")]

        self.assertIn("/tmp/snapshot.list", remove.split())
        self.assertNotIn("/etc/apt", self.text)

    def test_checks_the_snapshot_over_https_with_roots_of_a_fixed_hash_that_stay_out_of_the_image(self):
        self.assertRegex(
            self.text,
            r"(?m)^ADD --checksum=sha256:[0-9a-f]{64} \\\n +https://snapshot\.debian\.org/archive/debian/\$\{DEBIAN_SNAPSHOT\}/pool/main/c/ca-certificates/\S+\.deb /roots\.deb$",
        )
        [step] = [line for line in self.steps() if "apt-get" in line]

        self.assertIn("--mount=type=bind,from=roots,source=/roots.deb,target=/tmp/roots.deb", step)
        self.assertIn("-o Acquire::https::CAInfo=/tmp/roots.pem", step)
        self.assertNotRegex(self.text, r"(?m)^COPY .*roots")

    def test_deletes_the_compiled_zipimport_where_python_is_installed_and_still_imports_it(self):
        commands = self.install_commands()
        install = next(at for at, command in enumerate(commands) if command.startswith("apt-get ") and " install " in command)
        delete = commands.index("rm /usr/lib/python3.13/__pycache__/zipimport.cpython-313.pyc")

        self.assertLess(install, delete)
        self.assertEqual("python3 -B -c 'import zipimport'", commands[delete + 1])

    def test_starts_python_at_build_time_without_writing_compiled_files(self):
        steps = self.steps()
        install = next(at for at, line in enumerate(steps) if "apt-get" in line)
        starts = [start for line in steps[install + 1 :] for start in re.findall(r"\bpython3\b(?: -B)?", line)]

        self.assertEqual(["python3 -B"], starts)

    def test_holds_the_installer_and_the_pin_that_it_reads(self):
        copied = " ".join(re.findall(r"^COPY\s+(.+)$", self.text, re.MULTILINE)).split()

        for name in ("install_claude.py", "claude-release.json", "relay.py", "ws.py"):
            self.assertIn(name, copied)

    def test_holds_each_module_of_the_relay(self):
        copied = " ".join(re.findall(r"^COPY\s+(.+)$", self.text, re.MULTILINE)).split()
        modules = [name for name in os.listdir(HERE) if name.endswith(".py") and not name.startswith("test_")]

        self.assertEqual([], sorted(set(modules) - set(copied)))


if __name__ == "__main__":
    unittest.main()
