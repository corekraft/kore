import json
import os
import stat
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ONLY = "--ingress-allowed-spiffe-ids=spiffe://cluster.local/ns/agent-runtime/sa/agent-runtime"
DIGEST = "localhost:5001/kore-agent@sha256:" + "ab" * 32

FAKE = """#!/bin/sh
tool="${0##*/}"
echo "$tool $*" >> "$FAKES/calls"
case "$tool $*" in
  "kubectl "*"get deploy atenet-router"*) cat "$FAKES/router-args" ;;
  "docker image inspect"*) echo "$DIGEST" ;;
  "kubectl-ate get actor-template"*) [ -f "$FAKES/template" ] ;;
  "kubectl-ate create actor-template"*) cat > "$FAKES/template" ;;
esac
"""


class Scripts(unittest.TestCase):
    def setUp(self):
        self.fakes = tempfile.TemporaryDirectory()
        for tool in ("kubectl", "kubectl-ate", "docker"):
            path = os.path.join(self.fakes.name, tool)
            with open(path, "w") as file:
                file.write(FAKE)
            os.chmod(path, stat.S_IRWXU)
        self.routes([ONLY])

    def tearDown(self):
        self.fakes.cleanup()

    def routes(self, args):
        with open(os.path.join(self.fakes.name, "router-args"), "w") as file:
            file.write(json.dumps(["router", *args, "--preview="], separators=(",", ":")))

    def run_script(self, name, **changes):
        env = {
            "PATH": self.fakes.name + ":/usr/bin:/bin",
            "FAKES": self.fakes.name,
            "DIGEST": DIGEST,
            "KUBECONFIG": os.path.join(self.fakes.name, "kubeconfig"),
        }
        env.update(changes)
        env = {key: value for key, value in env.items() if value is not None}
        return subprocess.run(
            ["bash", os.path.join(HERE, name)], env=env, capture_output=True, text=True, timeout=60
        )

    def calls(self):
        path = os.path.join(self.fakes.name, "calls")
        if not os.path.exists(path):
            return []
        with open(path) as file:
            return file.read().splitlines()

    def template(self):
        with open(os.path.join(self.fakes.name, "template")) as file:
            return file.read()


class BuildTest(Scripts):
    def test_creates_the_actor_template_from_the_digest_of_the_pushed_image(self):
        ran = self.run_script("build.sh")

        self.assertEqual(0, ran.returncode, ran.stderr)
        self.assertIn("image: " + DIGEST, self.template())
        self.assertNotIn("IMAGE", self.template())

    def test_builds_the_image_that_holds_the_relay(self):
        self.run_script("build.sh")

        build = next(call for call in self.calls() if call.startswith("docker build"))
        context = build.split()[-1]
        self.assertTrue(os.path.isfile(os.path.join(context, "relay.py")), build)

    def test_replaces_an_actor_template_that_exists(self):
        self.run_script("build.sh")
        ran = self.run_script("build.sh")

        self.assertEqual(0, ran.returncode, ran.stderr)
        self.assertEqual(1, len([c for c in self.calls() if c.startswith("kubectl-ate delete actor-template")]))

    def test_builds_nothing_when_the_router_admits_another_caller(self):
        other = ONLY + ",spiffe://cluster.local/ns/other/sa/other"
        for args in ([other], [], [ONLY, other]):
            self.routes(args)

            ran = self.run_script("build.sh")

            self.assertEqual(1, ran.returncode, args)
            self.assertIn("Set " + ONLY + " on the deployment atenet-router", ran.stderr)
            self.assertFalse([c for c in self.calls() if not c.startswith("kubectl ")], args)

    def test_uses_no_default_kubeconfig(self):
        ran = self.run_script("build.sh", KUBECONFIG=None)

        self.assertEqual(1, ran.returncode)
        self.assertIn("Set KUBECONFIG to the kubeconfig of the trial cluster", ran.stderr)
        self.assertEqual([], self.calls())


if __name__ == "__main__":
    unittest.main()
