import bz2
import gzip
import io
import lzma
import tarfile
import zipfile
import zlib

MAX_DEPTH = 8
MAX_BYTES = 2 * 1024**3
NAMES = "(names)"


class ScanError(Exception):
    pass


def unread(place, why):
    return ScanError(
        "The scan did not read %s: %s. Nothing is pushed. Take that file out of the image, or ask the images lead to "
        "teach tools/image-scan to read it." % (place, why)
    )


def bounded(stream, place, max_bytes):
    data = stream.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise unread(place, "it is larger than %d bytes" % max_bytes)
    return data


def inflated(data, place, max_bytes):
    unpacker = zlib.decompressobj()
    out = unpacker.decompress(data, max_bytes + 1)
    if not unpacker.eof:
        raise unread(place, "its zlib stream is cut off or larger than %d bytes" % max_bytes)
    return out


PACKED = (
    (b"\x1f\x8b", lambda data: gzip.GzipFile(fileobj=io.BytesIO(data))),
    (b"\xfd7zXZ\x00", lambda data: lzma.LZMAFile(io.BytesIO(data))),
    (b"\x5d\x00\x00", lambda data: lzma.LZMAFile(io.BytesIO(data))),
    (b"BZh", lambda data: bz2.BZ2File(io.BytesIO(data))),
)
ZLIB = (b"\x78\x01", b"\x78\x5e", b"\x78\x9c", b"\x78\xda")
CLOSED = (
    b"\x28\xb5\x2f\xfd",
    b"7z\xbc\xaf\x27\x1c",
    b"Rar!\x1a\x07",
    b"\x04\x22\x4d\x18",
    b"\x02\x21\x4c\x18",
    b"LZIP",
    b"\x1f\x9d",
    b"\x89LZO\x00",
    b"MSCF",
    b"hsqs",
    b"070701",
    b"070702",
    b"\xed\xab\xee\xdb",
)
BROKEN = (OSError, EOFError, RuntimeError, ValueError, NotImplementedError, tarfile.TarError, zipfile.BadZipFile, lzma.LZMAError, zlib.error)


def tar_members(stream, place, max_bytes):
    names = []
    with tarfile.open(fileobj=stream, mode="r:") as archive:
        for member in archive:
            names.extend((member.name, member.linkname, *member.pax_headers.values()))
            if not member.isreg():
                continue
            name = member.name.removeprefix("./")
            data = bounded(archive.extractfile(member), place + name, max_bytes)
            if len(data) != member.size:
                raise unread(place + name, "the archive is cut off")
            yield name, data
        end = archive.offset
    stream.seek(end)
    while chunk := stream.read(1024 * 1024):
        if chunk.strip(b"\x00"):
            raise unread(place + NAMES, "data follows the end of the archive, or a header in it is broken")
    yield NAMES, "\n".join(name for name in names if name).encode(errors="surrogateescape")


def ar_members(data, place):
    position = 8
    names = []
    while position < len(data):
        header = data[position : position + 60]
        size = header[48:58].strip()
        start = position + 60
        if len(header) < 60 or header[58:60] != b"`\n" or not size.isdigit() or start + int(size) > len(data):
            raise unread(place, "its ar archive is broken or cut off")
        names.append(header[:16].strip())
        yield header[:16].decode("latin-1").strip(), data[start : start + int(size)]
        position = start + int(size) + int(size) % 2
    yield NAMES, b"\n".join(names)


def zip_members(data, place, max_bytes):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for info in archive.infolist():
            if not info.is_dir():
                with archive.open(info) as stream:
                    yield info.filename, bounded(stream, place + "!" + info.filename, max_bytes)


def opened(data, place, max_bytes):
    if data.startswith(CLOSED):
        raise unread(place, "it is packed in a format that the step cannot open")
    try:
        for magic, unpack in PACKED:
            if data.startswith(magic):
                return True, [(None, bounded(unpack(data), place, max_bytes))]
        if data.startswith(ZLIB):
            return True, [(None, inflated(data, place, max_bytes))]
        if data[257:262] == b"ustar":
            return False, list(tar_members(io.BytesIO(data), place + "!", max_bytes))
        if data.startswith(b"!<arch>\n"):
            return False, list(ar_members(data, place))
        if data.startswith(b"PK\x03\x04") or zipfile.is_zipfile(io.BytesIO(data)):
            return True, list(zip_members(data, place, max_bytes))
    except BROKEN as error:
        raise unread(place, "it is a broken or locked archive (%s)" % type(error).__name__) from None
    return True, None


def walk(path, data, layer, max_depth=MAX_DEPTH, max_bytes=MAX_BYTES, depth=0):
    keep, members = opened(data, layer + path, max_bytes)
    if keep:
        yield path, data
    if members is None:
        return
    if depth >= max_depth:
        raise unread(layer + path, "it is packed more than %d deep" % max_depth)
    for name, inner in members:
        yield from walk(path if name is None else "%s!%s" % (path, name), inner, layer, max_depth, max_bytes, depth + 1)
