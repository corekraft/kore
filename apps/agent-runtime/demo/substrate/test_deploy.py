import json
import os
import shutil
import subprocess
import tempfile
import unittest

APP = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PREFIX = "--ingress-allowed-spiffe-ids="
ONLY = PREFIX + "spiffe://cluster.local/ns/agent-runtime/sa/agent-runtime"
MEMBER = "user:system:serviceaccount:agent-runtime:agent-runtime"

FAKE = """#!/usr/bin/python3
import json, os, sys

fakes = os.environ["FAKES"]
tool = os.path.basename(sys.argv[0])
line = " ".join([tool, *sys.argv[1:]])
with open(os.path.join(fakes, "calls"), "a") as file:
    file.write(line + "\\n")


def read(name, default=""):
    path = os.path.join(fakes, name)
    if not os.path.exists(path):
        return default
    with open(path) as file:
        return file.read()


def write(name, text):
    with open(os.path.join(fakes, name), "w") as file:
        file.write(text)


def router():
    return json.loads(read("router-args"))


if tool == "mise":
    if read("broken-build"):
        sys.exit("e: the build failed")
    libs = os.path.join(sys.argv[sys.argv.index("-p") + 1], "build", "libs")
    os.makedirs(libs, exist_ok=True)
    open(os.path.join(libs, "agent-runtime-demo.jar"), "w").close()
elif "get deploy atenet-router -o json" in line and "jsonpath" not in line:
    containers = [{"name": "envoy"}, {"name": "atenet-router", "args": router()}]
    print(json.dumps({"spec": {"template": {"spec": {"containers": containers}}}}))
elif "get deploy atenet-router" in line:
    print(json.dumps(router(), separators=(",", ":")))
elif "patch deployment atenet-router" in line:
    with open(sys.argv[-1]) as file:
        write("router-args", json.dumps(json.load(file)["spec"]["template"]["spec"]["containers"][0]["args"]))
elif line == "kubectl apply -f -":
    write("applied", sys.stdin.read())
elif line.startswith("docker image inspect"):
    print(sys.argv[-1].rsplit(":", 1)[0] + "@sha256:" + "ab" * 32)
elif line.startswith("kubectl-ate get atespace"):
    if read("no-atespace"):
        sys.exit('Error: atespace "ate-demo-sandbox" not found')
elif line.startswith("kubectl-ate get access-policy"):
    if not read("policy"):
        sys.exit("Error: rpc error: code = NotFound desc = AccessPolicy not found")
    print(read("policy"))
elif line.startswith("kubectl-ate create access-policy"):
    write("policy", sys.stdin.read())
elif line.startswith("kubectl-ate get actor-template"):
    if not read("template"):
        sys.exit("Error: rpc error: code = NotFound desc = ActorTemplate not found")
elif line.startswith("kubectl-ate create actor-template"):
    write("template", sys.stdin.read())
"""


class DeployTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.fakes = os.path.join(self.folder.name, "fakes")
        os.mkdir(self.fakes)
        for tool in ("kubectl", "kubectl-ate", "docker", "mise"):
            path = os.path.join(self.fakes, tool)
            with open(path, "w") as file:
                file.write(FAKE)
            os.chmod(path, 0o700)
        self.app = os.path.join(self.folder.name, "app")
        for part in ("demo", "image"):
            shutil.copytree(os.path.join(APP, part), os.path.join(self.app, part))
        self.write("router-args", json.dumps(["router", ONLY, "--preview="]))

    def tearDown(self):
        self.folder.cleanup()

    def write(self, name, text):
        with open(os.path.join(self.fakes, name), "w") as file:
            file.write(text)

    def read(self, name):
        with open(os.path.join(self.fakes, name)) as file:
            return file.read()

    def deploy(self, **changes):
        env = {"PATH": self.fakes + ":/usr/bin:/bin", "FAKES": self.fakes, "KUBECONFIG": "/trial/kubeconfig"}
        env.update(changes)
        env = {key: value for key, value in env.items() if value is not None}
        script = os.path.join(self.app, "demo", "substrate", "deploy.sh")
        return subprocess.run(["bash", script], env=env, capture_output=True, text=True, timeout=60)

    def changes(self):
        if not os.path.exists(os.path.join(self.fakes, "calls")):
            return []
        verbs = (" patch ", " apply ", " create ", "docker push")
        return [call for call in self.read("calls").splitlines() if any(verb in call for verb in verbs)]

    def allowed(self):
        return [a for a in json.loads(self.read("router-args")) if a.startswith(PREFIX)]

    def test_applies_the_router_allowlist_again_after_a_reinstall(self):
        wide = PREFIX + "spiffe://cluster.local/ns/other/sa/other"
        for args in (["router", "--preview="], ["router", wide, "--preview="]):
            self.write("router-args", json.dumps(args))

            ran = self.deploy()

            self.assertEqual(0, ran.returncode, ran.stderr)
            self.assertEqual([ONLY], self.allowed())
            self.assertIn("--preview=", self.read("router-args"))

    def test_leaves_the_arguments_of_a_router_that_is_right_in_their_order(self):
        self.deploy()

        self.assertEqual(["router", ONLY, "--preview="], json.loads(self.read("router-args")))

    def test_gives_the_service_the_template_of_the_build_and_the_pushed_image(self):
        ran = self.deploy()

        self.assertEqual(0, ran.returncode, ran.stderr)
        applied = self.read("applied")
        template = self.read("template").split("name: ", 1)[1].split()[0]
        self.assertIn("--agent-runtime.substrate.template=" + template + "\n", applied)
        self.assertIn("image: localhost:5001/kore-agent-runtime@sha256:", applied)

    def test_creates_the_access_policy_and_the_template_one_time_over_two_runs(self):
        self.deploy()

        ran = self.deploy()

        self.assertEqual(0, ran.returncode, ran.stderr)
        self.assertIn(MEMBER, self.read("policy"))
        self.assertEqual(2, len([c for c in self.changes() if " create " in c]))

    def test_does_not_change_an_access_policy_that_lacks_the_service(self):
        self.write("policy", "bindings:\n- role: editor\n  members:\n  - " + MEMBER + "-other\n")

        ran = self.deploy()

        self.assertEqual(1, ran.returncode)
        self.assertIn("kubectl-ate update access-policy -a ate-demo-sandbox", ran.stderr)
        self.assertEqual([], self.changes())

    def test_changes_nothing_in_the_cluster_when_it_cannot_start(self):
        for flag, said in (("broken-build", "the build failed"), ("no-atespace", "create atespace ate-demo-sandbox")):
            self.write(flag, "yes")

            ran = self.deploy()

            self.assertEqual(1, ran.returncode, flag)
            self.assertIn(said, ran.stderr)
            self.assertEqual([], self.changes(), flag)
            os.remove(os.path.join(self.fakes, flag))

    def test_uses_no_default_kubeconfig(self):
        ran = self.deploy(KUBECONFIG=None)

        self.assertEqual(1, ran.returncode)
        self.assertIn("Set KUBECONFIG to the kubeconfig of the trial cluster", ran.stderr)
        self.assertEqual([], self.changes())


if __name__ == "__main__":
    unittest.main()
