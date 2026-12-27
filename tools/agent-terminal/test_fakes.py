import base64
import os
import socket
import ssl
import tempfile
import unittest

from fakes import Authority, Fake

PATH = "/api/v1/agent-sandboxes/sbx-1/terminal?name=main&rows=31&cols=101"


def dial(port, ca):
    context = ssl.create_default_context(cafile=ca)
    key = base64.b64encode(os.urandom(16)).decode()
    request = (
        "GET %s HTTP/1.1\r\nHost: agents.test\r\nUpgrade: websocket\r\n"
        "Connection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n"
    ) % (PATH, key)
    with socket.create_connection(("127.0.0.1", port)) as raw:
        with context.wrap_socket(raw, server_hostname="agents.test") as tls:
            tls.sendall(request.encode())
            try:
                while tls.recv(4096):
                    pass
            except ssl.SSLEOFError:
                pass


class FakeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.authority = Authority(cls.directory.name, "internal-ca")
        cls.context = cls.authority.server_context("agents.test")

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    def serve(self, relay):
        service = Fake(self.context)
        service.terminals = [relay]
        return service

    def test_drops_the_connection_error_that_a_cut_leaves_behind(self):
        def cut_by_reset(connection, reader):
            raise ConnectionResetError("the connection was cut")

        service = self.serve(cut_by_reset)

        dial(service.port, self.authority.ca)
        service.close()

    def test_fails_the_test_when_a_relay_raises_another_error(self):
        def broken(connection, reader):
            raise ValueError("planted fault")

        service = self.serve(broken)

        dial(service.port, self.authority.ca)
        with self.assertRaises(AssertionError) as failed:
            service.close()

        self.assertIn("ValueError: planted fault", str(failed.exception))

    def test_fails_the_test_when_a_relay_raises_an_os_error_that_is_not_a_connection_error(self):
        def missing(connection, reader):
            raise FileNotFoundError("the key file is missing")

        service = self.serve(missing)

        dial(service.port, self.authority.ca)
        with self.assertRaises(AssertionError) as failed:
            service.close()

        self.assertIn("FileNotFoundError: the key file is missing", str(failed.exception))

    def test_a_cut_test_whose_relay_has_a_planted_fault_is_red(self):
        outer = self

        class CutTest(unittest.TestCase):
            def setUp(self):
                self.service = Fake(outer.context)
                self.addCleanup(self.service.close)

            def test_the_relay_faults_after_the_cut(self):
                def planted(connection, reader):
                    raise ValueError("planted fault")

                self.service.terminals = [planted]
                dial(self.service.port, outer.authority.ca)

        result = unittest.TestResult()
        CutTest("test_the_relay_faults_after_the_cut").run(result)

        self.assertEqual([], result.errors)
        self.assertEqual(1, len(result.failures))
        self.assertIn("ValueError: planted fault", result.failures[0][1])


if __name__ == "__main__":
    unittest.main()
