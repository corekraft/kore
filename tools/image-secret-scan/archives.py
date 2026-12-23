import bz2
import io
import lzma
import struct
import tarfile
import zipfile
import zlib

MAX_DEPTH = 8
MAX_BYTES = 2 * 1024**3
NAMES = "(names)"
CHUNK = 64 * 1024
STEP = 1024 * 1024


class ScanError(Exception):
    pass


def unread(place, why):
    return ScanError(
        "The scan did not read %s: %s. Nothing is pushed. Take that file out of the image, or ask the images lead to "
        "teach tools/image-secret-scan to read it." % (place, why)
    )


def bounded(stream, place, max_bytes):
    data = stream.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise unread(place, "it is larger than %d bytes" % max_bytes)
    return data


def inflate(source, sink, factory, place, max_bytes):
    unpacker, rest, written = factory(), b"", 0
    while chunk := rest or source.read(CHUNK):
        rest = b""
        if unpacker.eof:
            chunk = chunk.lstrip(b"\x00")
            if not chunk:
                continue
            unpacker = factory()
        piece = unpacker.decompress(chunk, STEP)
        while piece:
            written += len(piece)
            if written > max_bytes:
                raise unread(place, "it is larger than %d bytes" % max_bytes)
            sink.write(piece)
            if unpacker.eof:
                break
            piece = unpacker.decompress(getattr(unpacker, "unconsumed_tail", b""), STEP)
        if unpacker.eof:
            rest = unpacker.unused_data
    if not unpacker.eof:
        raise unread(place, "its packed stream is cut off, or data follows it")


PACKED = (
    (b"\x1f\x8b", lambda: zlib.decompressobj(31)),
    (b"\xfd7zXZ\x00", lambda: lzma.LZMADecompressor(lzma.FORMAT_XZ)),
    (b"\x5d\x00\x00", lambda: lzma.LZMADecompressor(lzma.FORMAT_ALONE)),
    (b"BZh", bz2.BZ2Decompressor),
    ((b"\x78\x01", b"\x78\x5e", b"\x78\x9c", b"\x78\xda"), zlib.decompressobj),
)


def factory_for(data):
    return next((factory for magic, factory in PACKED if data.startswith(magic)), None)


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
    b"xar!",
    b"PACK\x00\x00\x00",
    b"\xff\x06\x00\x00sNaPpY",
    *(bytes((first,)) + b"*M\x18" for first in range(0x50, 0x60)),
)
BROKEN = (OSError, EOFError, RuntimeError, ValueError, NotImplementedError, tarfile.TarError, zipfile.BadZipFile, lzma.LZMAError, zlib.error, struct.error)


def is_tar(data):
    try:
        tarfile.TarInfo.frombuf(data[:512], "utf-8", "surrogateescape")
    except tarfile.HeaderError:
        return False
    return True


def only_zeros(stream, end, place):
    stream.seek(end)
    while chunk := stream.read(1024 * 1024):
        if chunk.strip(b"\x00"):
            raise unread(place, "data follows the end of the archive, or a header in it is broken")


def tar_members(stream, place, max_bytes):
    names = []
    with tarfile.open(fileobj=stream, mode="r:") as archive:
        for member in archive:
            names.extend((member.name, member.linkname, *member.pax_headers.values()))
            if member.type not in tarfile.SUPPORTED_TYPES:
                raise unread(place + member.name, "its tar entry has a type that the step does not know")
            if not member.isreg():
                continue
            name = member.name.removeprefix("./")
            data = bounded(archive.extractfile(member), place + name, max_bytes)
            if len(data) != member.size:
                raise unread(place + name, "the archive is cut off")
            yield name, data
        end = archive.offset
    only_zeros(stream, end, place + NAMES)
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
        infos = sorted(archive.infolist(), key=lambda info: info.header_offset)
        position = archive.start_dir
    ends = [info.header_offset for info in infos[1:]] + [position]
    covered = (infos[0].header_offset if infos else position) == 0
    for info, end in zip(infos, ends):
        inner = place + "!" + info.filename
        method, name_size, extra_size = struct.unpack_from("<H16xHH", data, info.header_offset + 8)
        start = info.header_offset + 30 + name_size + extra_size
        covered = covered and end - start - info.compress_size in ((12, 16, 20, 24) if info.flag_bits & 0x8 else (0,))
        content = data[start : start + info.compress_size]
        stream = zlib.decompressobj(-15)
        if info.compress_type == zipfile.ZIP_DEFLATED:
            content = stream.decompress(content, max_bytes + 1)
        if len(content) > max_bytes:
            raise unread(inner, "it is larger than %d bytes" % max_bytes)
        cut = info.compress_type == zipfile.ZIP_DEFLATED and (not stream.eof or stream.unused_data)
        known = info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) and method == info.compress_type
        if info.flag_bits & 0x1 or not known or cut or len(content) != info.file_size:
            raise unread(inner, "its zip entry is locked, or is not what its directory declares")
        if content or not info.is_dir():
            yield info.filename, content
    while data.startswith(b"PK\x01\x02", position):
        position += 46 + sum(struct.unpack_from("<HHH", data, position + 28))
    if data.startswith(b"PK\x06\x06", position):
        position += 12 + struct.unpack_from("<Q", data, position + 4)[0]
    if data.startswith(b"PK\x06\x07", position):
        position += 20
    if data.startswith(b"PK\x05\x06", position):
        position += 22 + struct.unpack_from("<H", data, position + 20)[0]
    if not covered or data[position:].strip(b"\x00"):
        raise unread(place, "its zip archive holds bytes that no entry of its directory accounts for")


def opened(data, place, max_bytes):
    if data.startswith(CLOSED):
        raise unread(place, "it is packed in a format that the step cannot open")
    try:
        if factory := factory_for(data):
            out = io.BytesIO()
            inflate(io.BytesIO(data), out, factory, place, max_bytes)
            return True, [(None, out.getvalue())]
        if data[257:262] == b"ustar" or is_tar(data):
            return False, list(tar_members(io.BytesIO(data), place + "!", max_bytes))
        if data.startswith(b"!<arch>\n"):
            return False, list(ar_members(data, place))
        if data.startswith(b"JM\x01\x00"):
            return True, list(zip_members(data[4:], place, max_bytes))
        if data.startswith(b"PK\x03\x04") or zipfile.is_zipfile(io.BytesIO(data)):
            return True, list(zip_members(data, place, max_bytes))
    except MemoryError:
        raise unread(place, "it does not fit in memory") from None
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
