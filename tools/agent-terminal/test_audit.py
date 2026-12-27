import os
import shutil
import subprocess
import tempfile
import unittest

import audit

WRITING_FLAGS = (
    ("O_WRONLY", os.O_WRONLY),
    ("O_RDWR", os.O_RDWR),
    ("O_CREAT", os.O_RDONLY | os.O_CREAT),
    ("O_TRUNC", os.O_WRONLY | os.O_TRUNC),
    ("O_APPEND", os.O_WRONLY | os.O_APPEND),
)


class WriteAuditTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = self.join("made-up.txt")
        open(self.path, "x").close()

    def join(self, name):
        return os.path.join(self.directory.name, name)

    def test_flags_each_os_open_that_can_write(self):
        for name, flags in WRITING_FLAGS:
            with self.subTest(flag=name):
                seen = audit.during(lambda: os.close(os.open(self.path, flags)))

                self.assertEqual(["write " + self.path], seen)

    def test_does_not_flag_an_os_open_that_only_reads(self):
        seen = audit.during(lambda: os.close(os.open(self.path, os.O_RDONLY)))

        self.assertEqual([], seen)

    def test_flags_an_open_in_a_write_mode(self):
        seen = audit.during(lambda: open(self.path, "w").close())

        self.assertEqual(["write " + self.path], seen)

    def test_flags_each_call_that_changes_the_disk_without_an_open(self):
        def made(name):
            open(self.join(name), "x").close()
            return self.join(name)

        cases = {
            "os.mkdir": lambda: os.mkdir(self.join("made-dir")),
            "os.rename": lambda: os.rename(made("renamed-from"), self.join("renamed-to")),
            "os.rmdir": lambda: (os.mkdir(self.join("gone-dir")), os.rmdir(self.join("gone-dir"))),
            "os.remove": lambda: os.remove(made("removed")),
            "os.link": lambda: os.link(made("linked-from"), self.join("linked-to")),
            "os.symlink": lambda: os.symlink(made("symlink-from"), self.join("symlink-to")),
            "os.truncate": lambda: os.truncate(made("truncated"), 0),
            "shutil.copyfile": lambda: shutil.copyfile(made("copied-from"), self.join("copied-to")),
            "shutil.move": lambda: shutil.move(made("moved-from"), self.join("moved-to")),
            "shutil.rmtree": lambda: (os.mkdir(self.join("tree")), shutil.rmtree(self.join("tree"))),
        }

        for event, action in cases.items():
            with self.subTest(event=event):
                self.assertIn(event, audit.during(action))

    def test_flags_each_call_that_starts_a_program(self):
        cases = {
            "subprocess.Popen": lambda: subprocess.Popen(["/bin/true"]).wait(),
            "os.system": lambda: os.system("true"),
            "os.posix_spawn": lambda: os.waitpid(os.posix_spawn("/bin/true", ["true"], {}), 0),
            "os.exec": lambda: audit.watch("os.exec", ("/bin/true", ["true"], {})),
            "os.fork": lambda: audit.watch("os.fork", ()),
            "os.forkpty": lambda: audit.watch("os.forkpty", ()),
        }

        for event, action in cases.items():
            with self.subTest(event=event):
                self.assertIn(event, audit.during(action))


if __name__ == "__main__":
    unittest.main()
