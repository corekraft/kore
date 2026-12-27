import errno
import gzip
import io
import json
import pathlib
import tarfile
import tempfile
import unittest
from unittest import mock

import archives
import image_file
from test_archives import tar_of


class ImageCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = pathlib.Path(folder.name)

    def image(self, *layers, env=(), labels=None, name="service", images=1, packed=lambda data: data, extra=()):
        config = {"config": {"Env": list(env), "Labels": labels or {}, "Cmd": ["run"]}, "history": [{"created_by": "made"}]}
        files = [("config.json", json.dumps(config).encode())]
        names = []
        for number, layer in enumerate(layers, start=1):
            data = layer if isinstance(layer, bytes) else tar_of(layer)
            files.append(("layer%d.tar" % number, packed(data)))
            names.append("layer%d.tar" % number)
        files.append(("manifest.json", json.dumps([{"Config": "config.json", "Layers": names}] * images).encode()))
        path = self.folder / (name + ".tar")
        path.write_bytes(tar_of([*files, *extra]))
        return name, str(path)

    def appended(self, member):
        name, path = self.image([])
        with tarfile.open(path, "a") as archive:
            archive.addfile(member)
        return name, path


class WhatItGivesTest(ImageCase):
    def given(self, image):
        return {place: (path, data) for place, path, data in image_file.files(image[1])}

    def test_gives_each_file_of_each_layer_also_one_that_a_later_layer_deletes(self):
        given = self.given(self.image([("app/env", b"first")], [("app/.wh.env", b"")]))

        self.assertEqual(("app/env", b"first"), given["layer 1: app/env"])
        self.assertIn("layer 2: app/.wh.env", given)

    def test_reads_a_packed_layer(self):
        given = self.given(self.image([("a", b"content")], packed=gzip.compress))

        self.assertEqual(("a", b"content"), given["layer 1: a"])

    def test_gives_a_member_that_the_manifest_does_not_name(self):
        old = tar_of([("env", b"old")])

        given = self.given(self.image([("a", b"x")], extra=[("old.tar", old), ("repositories", b"{}")]))

        self.assertEqual(("old.tar!env", b"old"), given["image file: old.tar!env"])
        self.assertEqual(("repositories", b"{}"), given["image file: repositories"])

    def test_gives_the_names_the_link_targets_and_the_extended_values_of_the_members(self):
        member = tarfile.TarInfo("a-link")
        member.type, member.linkname, member.pax_headers = tarfile.SYMTYPE, "a-target", {"comment": "a-comment"}

        names = self.given(self.appended(member))["image file: names"][1]

        for written in (b"manifest.json", b"a-link", b"a-target", b"a-comment"):
            self.assertIn(written, names)

    def test_gives_each_environment_value_and_each_label_with_its_name_as_a_file_of_its_own(self):
        given = self.given(self.image([], env=["TOKEN=value-one"], labels={"note": "value-two"}))

        self.assertEqual(("env/TOKEN", b"TOKEN=value-one"), given["configuration: env/TOKEN"])
        self.assertEqual(("label/note", b"note=value-two"), given["configuration: label/note"])

    def test_gives_the_command_and_the_history_of_the_configuration(self):
        path, data = self.given(self.image([]))["configuration"]

        self.assertEqual("configuration", path)
        self.assertIn(b'"Cmd": ["run"]', data)
        self.assertIn(b'"created_by": "made"', data)


class WhatStopsItTest(ImageCase):
    def refused(self, image):
        with self.assertRaises(archives.ScanError) as raised:
            list(image_file.files(image[1]))
        return str(raised.exception)

    def test_stops_when_the_file_holds_two_images(self):
        self.assertIn("2 images", self.refused(self.image([], images=2)))

    def test_stops_at_data_after_the_packed_stream_of_a_layer(self):
        image = self.image([("a", b"x")], packed=lambda data: gzip.compress(data) + b"more")

        self.assertIn("layer 1", self.refused(image))

    def test_stops_at_data_after_the_end_of_a_layer(self):
        self.assertIn("layer 1", self.refused(self.image(tar_of([("a", b"x")]) + b"more")))

    def test_stops_when_a_layer_holds_more_files_than_the_step_read(self):
        image = self.image([("a", b"x"), ("b", b"y")])
        read = archives.tar_members

        def one_short(stream, place, max_bytes):
            return iter(list(read(stream, place, max_bytes))[1:])

        with mock.patch.object(archives, "tar_members", one_short):
            self.assertIn("2 files, and the step read 1", self.refused(image))

    def test_stops_with_the_error_of_the_host_when_the_disk_is_full(self):
        image = self.image([("a", b"x")])
        full = OSError(errno.ENOSPC, "No space left on device")

        with mock.patch.object(image_file.shutil, "copyfileobj", side_effect=full), self.assertRaises(OSError) as raised:
            list(image_file.files(image[1]))

        self.assertIs(full, raised.exception)

    def test_says_which_layer_does_not_fit_in_memory(self):
        image = self.image([("a", b"x")])

        with mock.patch.object(image_file.shutil, "copyfileobj", side_effect=MemoryError):
            refusal = self.refused(image)

        self.assertIn("layer 1", refusal)
        self.assertIn("does not fit in memory", refusal)

    def test_stops_when_two_members_of_the_image_file_have_one_name(self):
        self.assertIn("same name", self.refused(self.image([("a", b"x")], extra=[("layer1.tar", b"other")])))

    def test_stops_at_a_key_that_stands_twice_in_the_manifest_or_the_configuration(self):
        listed = b'[{"Config": "config.json", "Layers": []}]'
        cases = {"manifest": (b'[{"Config": "c", "Config": "config.json", "Layers": []}]', b"{}"),
                 "configuration": (listed, b'{"config": {"Env": ["A=1"], "Env": []}}')}
        for case, (manifest, config) in cases.items():
            with self.subTest(case):
                path = self.folder / (case + ".tar")
                path.write_bytes(tar_of([("config.json", config), ("manifest.json", manifest)]))

                self.assertIn("twice", self.refused((case, str(path))))

    def test_stops_at_data_after_the_end_of_the_image_file(self):
        name, path = self.image([])
        pathlib.Path(path).write_bytes(pathlib.Path(path).read_bytes() + b"more")

        self.assertIn("follows the end", self.refused((name, path)))

    def test_stops_at_a_member_of_the_image_file_of_a_type_that_it_does_not_know(self):
        member = tarfile.TarInfo("odd")
        member.type = b"Z"

        self.assertIn("type that the step does not know", self.refused(self.appended(member)))

    def test_stops_at_a_broken_image_file(self):
        path = self.folder / "broken.tar"
        path.write_bytes(b"not a tar archive")

        self.assertIn("broken.tar", self.refused(("service", str(path))))


if __name__ == "__main__":
    unittest.main()
