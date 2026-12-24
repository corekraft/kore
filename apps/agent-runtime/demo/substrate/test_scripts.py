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
  "kubectl "*"rollout status"*)
    [ ! -f "$FAKES/stuck" ] || { echo "error: timed out waiting for the condition" >&2; exit 1; } ;;
  "kubectl "*"get deploy atenet-router"*) cat "$FAKES/router-args" ;;
  "docker image inspect"*) echo "$DIGEST" ;;
  "kubectl-ate get actor-template "*)
    [ ! -f "$FAKES/down" ] || { echo "Error: rpc error: code = Unavailable desc = no connection" >&2; exit 1; }
    [ -f "$FAKES/template-$3" ] || { echo "Error: rpc error: code = NotFound desc = not found" >&2; exit 1; } ;;
  "kubectl-ate create actor-template"*)
    cat > "$FAKES/manifest"
    [ ! -f "$FAKES/fail-once" ] || { rm "$FAKES/fail-once"; echo "Error: rpc error: code = Unavailable" >&2; exit 1; }
    cp "$FAKES/manifest" "$FAKES/template-$(sed -n 's/^  name: //p' "$FAKES/manifest")" ;;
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

    def flag(self, name):
        with open(os.path.join(self.fakes.name, name), "w"):
            pass

    def templates(self):
        found = {}
        for name in os.listdir(self.fakes.name):
            if name.startswith("template-"):
                with open(os.path.join(self.fakes.name, name)) as file:
                    found[name[len("template-") :]] = file.read()
        return found

    def changes(self):
        return [c for c in self.calls() if c.startswith(("kubectl-ate create", "kubectl-ate delete"))]


class BuildTest(Scripts):
    def test_creates_the_actor_template_from_the_digest_and_prints_its_name(self):
        ran = self.run_script("build.sh")

        self.assertEqual(0, ran.returncode, ran.stderr)
        [(name, manifest)] = self.templates().items()
        self.assertRegex(name, "^agent-template-[0-9a-f]{12}$")
        self.assertEqual(name + "\n", ran.stdout)
        self.assertIn("image: " + DIGEST, manifest)

    def test_builds_the_image_that_holds_the_relay(self):
        self.run_script("build.sh")

        build = next(call for call in self.calls() if call.startswith("docker build"))
        context = build.split()[-1]
        self.assertTrue(os.path.isfile(os.path.join(context, "relay.py")), build)

    def test_a_second_run_with_the_same_image_changes_nothing(self):
        first = self.run_script("build.sh")

        second = self.run_script("build.sh")

        self.assertEqual(0, second.returncode, second.stderr)
        self.assertEqual(first.stdout, second.stdout)
        self.assertEqual(1, len(self.changes()))

    def test_a_new_image_gets_a_new_template_and_keeps_the_old_one(self):
        first = self.run_script("build.sh")

        second = self.run_script("build.sh", DIGEST="localhost:5001/kore-agent@sha256:" + "cd" * 32)

        self.assertNotEqual(first.stdout, second.stdout)
        self.assertEqual(2, len(self.templates()))
        self.assertFalse([c for c in self.changes() if "delete" in c])

    def test_a_run_after_a_failed_create_makes_the_one_template(self):
        self.flag("fail-once")
        failed = self.run_script("build.sh")

        again = self.run_script("build.sh")

        self.assertEqual(1, failed.returncode)
        self.assertIn("then run this again", failed.stderr)
        self.assertEqual(0, again.returncode, again.stderr)
        [name] = self.templates()
        self.assertEqual(name + "\n", again.stdout)

    def test_stops_with_the_cause_when_the_template_cannot_be_read(self):
        self.flag("down")

        ran = self.run_script("build.sh")

        self.assertEqual(1, ran.returncode)
        self.assertIn("code = Unavailable", ran.stderr)
        self.assertIn("Check that KUBECONFIG names the trial cluster", ran.stderr)
        self.assertEqual([], self.changes())

    def test_says_how_to_set_the_registry_when_docker_holds_no_digest_for_it(self):
        ran = self.run_script("build.sh", REGISTRY="docker.io/kore")

        self.assertEqual(1, ran.returncode)
        self.assertIn("Set REGISTRY to the registry name as docker image inspect shows it", ran.stderr)
        self.assertEqual([], self.changes())

    def test_builds_nothing_while_the_router_rollout_is_not_done(self):
        self.flag("stuck")

        ran = self.run_script("build.sh")

        self.assertEqual(1, ran.returncode)
        self.assertIn("atenet-router is not ready or its rollout is not done", ran.stderr)
        self.assertIn("kubectl -n ate-system describe deploy atenet-router", ran.stderr)
        self.assertFalse([c for c in self.calls() if not c.startswith("kubectl ")])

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
