import bz2
import gzip
import io
import lzma
import tarfile
import tracemalloc
import unittest
import zipfile
import zlib
from unittest import mock

import archives

VALUE = b"made-up-text"
PACKED_SAMPLES = {
    "gzip": gzip.compress(VALUE),
    "xz": lzma.compress(VALUE),
    "lzma": lzma.compress(VALUE, format=lzma.FORMAT_ALONE),
    "bzip2": bz2.compress(VALUE),
    "zlib": zlib.compress(VALUE),
}


def tar_of(files, mode="w", links=()):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode=mode) as archive:
        for name, data in files:
            member = tarfile.TarInfo(name)
            member.size = len(data)
            archive.addfile(member, io.BytesIO(data))
        for name, target in links:
            member = tarfile.TarInfo(name)
            member.type = tarfile.SYMTYPE
            member.linkname = target
            archive.addfile(member)
    return buffer.getvalue()


def zip_of(name, data):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(name, data)
    return buffer.getvalue()


def ar_of(name, data):
    header = b"%-16s%-12s%-6s%-6s%-8s%-10d`\n" % (name.encode(), b"0", b"0", b"0", b"644", len(data))
    return b"!<arch>\n" + header + data + b"\n" * (len(data) % 2)


def v7_tar(name, data):
    whole = bytearray(tar_of([(name, data)]))
    whole[257:345] = bytes(88)
    whole[148:156] = b" " * 8
    whole[148:156] = b"%06o\0 " % sum(whole[:512])
    return bytes(whole)


def walked(data, **limits):
    return dict(archives.walk("f", data, "layer 1: ", **limits))


class OpensTest(unittest.TestCase):
    def test_gives_a_plain_file_as_it_is(self):
        self.assertEqual({"f": VALUE}, walked(VALUE))
        self.assertEqual({"f": b"PACKAGE=x"}, walked(b"PACKAGE=x"))

    def test_gives_each_member_of_an_archive_inside_an_archive(self):
        jar = zip_of("lib/inner.jar", zip_of("App.class", VALUE))

        self.assertEqual(VALUE, walked(jar)["f!lib/inner.jar!App.class"])

    def test_gives_the_content_of_each_packed_stream(self):
        for kind, data in PACKED_SAMPLES.items():
            with self.subTest(kind):
                self.assertIn(("f", VALUE), list(archives.walk("f", data, "")))

    def test_opens_each_stream_of_a_packed_file_that_holds_two_with_padding(self):
        for kind, data in PACKED_SAMPLES.items():
            with self.subTest(kind):
                self.assertIn(("f", VALUE + VALUE), list(archives.walk("f", data + b"\x00" * 4 + data, "")))

    def test_gives_the_members_of_a_zip_archive_that_was_written_as_a_stream(self):
        class Unseekable(io.BytesIO):
            def seek(self, *_):
                raise OSError

        buffer = Unseekable()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("a", VALUE)
            archive.writestr("b", VALUE)

        self.assertEqual(VALUE, walked(buffer.getvalue())["f!b"])

    def test_gives_the_members_of_a_tar_archive_without_the_ustar_mark(self):
        self.assertEqual(VALUE, walked(v7_tar("logs.gz", gzip.compress(VALUE)))["f!logs.gz"])

    def test_gives_the_members_of_a_java_module_file(self):
        self.assertEqual(VALUE, walked(b"JM\x01\x00" + zip_of("a", VALUE))["f!a"])

    def test_gives_the_content_of_a_zip_entry_that_is_named_as_a_folder(self):
        self.assertEqual(VALUE, walked(zip_of("abc_", VALUE).replace(b"abc_", b"abc/"))["f!abc/"])

    def test_gives_the_members_of_an_ar_archive(self):
        self.assertEqual(VALUE, walked(ar_of("control", VALUE))["f!control"])

    def test_gives_the_names_and_link_targets_of_a_tar_archive(self):
        data = tar_of([("name-in-archive", b"x")], links=[("link", "target-of-link")])

        names = walked(data)["f!(names)"]

        self.assertIn(b"name-in-archive", names)
        self.assertIn(b"target-of-link", names)


class StopsTest(unittest.TestCase):
    def refused(self, data, **limits):
        with self.assertRaises(archives.ScanError) as raised:
            walked(data, **limits)
        self.assertIn("layer 1: f", str(raised.exception))
        return str(raised.exception)

    def test_stops_at_data_after_the_end_of_a_tar_archive(self):
        self.refused(tar_of([("a", b"x")]) + VALUE)

    def test_stops_at_a_broken_header_after_the_first_member_of_a_tar_archive(self):
        whole = tar_of([("a", b"x"), ("b", VALUE)])

        self.refused(whole[:1024] + b"\xff" * 512 + whole[1536:])

    def test_stops_at_a_tar_member_that_is_cut_off(self):
        self.refused(tar_of([("a", b"x" * 4000)])[:2048])

    def test_stops_at_an_ar_member_that_is_cut_off(self):
        self.refused(ar_of("control", VALUE)[:-4])

    def test_stops_at_a_broken_packed_stream(self):
        self.refused(b"\x1f\x8b\x08\x00broken")

    def test_stops_at_other_data_after_a_packed_stream(self):
        for kind, data in PACKED_SAMPLES.items():
            other = lzma.compress(VALUE) if kind == "gzip" else gzip.compress(VALUE)
            with self.subTest(kind):
                self.refused(data + other)

    def test_stops_at_a_tar_entry_of_a_type_that_it_does_not_know(self):
        buffer = io.BytesIO()
        with tarfile.open(fileobj=buffer, mode="w") as archive:
            member = tarfile.TarInfo("odd")
            member.type, member.size = b"Z", len(VALUE)
            archive.addfile(member, io.BytesIO(VALUE))

        self.refused(buffer.getvalue())

    def test_stops_at_bytes_of_a_zip_archive_that_no_entry_accounts_for(self):
        clean = zip_of("clean", b"x")
        cases = {"two joined": zip_of("a", VALUE) + clean, "data in front": b"#!/bin/sh\n" + clean, "data behind": clean + VALUE}
        for case, data in cases.items():
            with self.subTest(case):
                self.refused(data)

    def test_stops_at_a_zip_entry_that_is_not_what_its_directory_declares(self):
        whole = zip_of("a", VALUE * 4)
        size_at = whole.index(b"PK\x01\x02") + 24
        for case, at, written in (("a shorter size", size_at, (4).to_bytes(4, "little")), ("another method", 8, bytes(2))):
            with self.subTest(case):
                self.refused(whole[:at] + written + whole[at + len(written) :])

    def test_stops_a_packed_stream_before_it_holds_much_more_than_the_limit(self):
        small = bz2.compress(bytes(32 * 1024 * 1024))
        tracemalloc.start()
        self.addCleanup(tracemalloc.stop)

        self.refused(small, max_bytes=1024)

        self.assertLess(tracemalloc.get_traced_memory()[1], 16 * 1024 * 1024)

    def test_says_that_a_file_does_not_fit_in_memory(self):
        with mock.patch.object(archives, "inflate", side_effect=MemoryError):
            self.assertIn("does not fit in memory", self.refused(gzip.compress(VALUE)))

    def test_stops_at_a_packed_format_that_it_cannot_open(self):
        for magic in (b"\x28\xb5\x2f\xfd", b"LZIP", b"\x1f\x9d", b"\x89LZO\x00", b"MSCF", b"hsqs", b"\x02\x21\x4c\x18", b"P*M\x18", b"_*M\x18", b"xar!", b"\xff\x06\x00\x00sNaPpY", b"PACK\x00\x00\x00\x02"):
            with self.subTest(magic):
                self.refused(magic + b"\x00" * 8)

    def test_stops_at_an_archive_deeper_than_the_limit(self):
        self.assertIn("deep", self.refused(zip_of("b.zip", zip_of("c", VALUE)), max_depth=1))

    def test_stops_at_a_member_larger_than_the_limit(self):
        self.assertIn("larger", self.refused(zip_of("c", b"x" * 5000), max_bytes=4000))


if __name__ == "__main__":
    unittest.main()
