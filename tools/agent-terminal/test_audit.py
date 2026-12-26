import os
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
        self.path = os.path.join(self.directory.name, "made-up.txt")
        open(self.path, "x").close()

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


if __name__ == "__main__":
    unittest.main()
