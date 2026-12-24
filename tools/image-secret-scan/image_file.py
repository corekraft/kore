import json
import shutil
import tarfile
import tempfile

import archives

LAYER_BYTES = 20 * 1024**3


def parsed(data, label):
    def once(pairs):
        found = dict(pairs)
        if len(found) != len(pairs):
            raise archives.unread(label, "a key stands twice in it, and only one of the two would be read")
        return found

    return json.loads(data, object_pairs_hook=once)


def configuration(data):
    config = parsed(data, "the configuration of the image")
    settings = config.get("config") or {}
    for variable in settings.pop("Env", None) or []:
        yield "env/" + variable.partition("=")[0], variable.encode()
    for name, value in (settings.pop("Labels", None) or {}).items():
        yield "label/" + name, ("%s=%s" % (name, value)).encode()
    yield "configuration", json.dumps(config).encode()


def stop(label, error):
    if getattr(error, "errno", None):
        raise error
    raise archives.unread(label, "it is broken (%s)" % type(error).__name__) from error


def unpacked(stream, plain, label):
    head = stream.read(8)
    stream.seek(0)
    if head.startswith(archives.CLOSED):
        raise archives.unread(label, "it is packed in a format that the step cannot open")
    try:
        if factory := archives.factory_for(head):
            archives.inflate(stream, plain, factory, label, LAYER_BYTES)
        else:
            shutil.copyfileobj(stream, plain)
    except MemoryError:
        raise archives.unread(label, "it does not fit in memory") from None
    except archives.BROKEN as error:
        stop(label, error)
    if plain.tell() > LAYER_BYTES:
        raise archives.unread(label, "it is larger than %d bytes" % LAYER_BYTES)
    plain.seek(0)


def regular_files(plain):
    with tarfile.open(fileobj=plain, mode="r:") as archive:
        count = sum(1 for member in archive if member.isreg())
    plain.seek(0)
    return count


def layer_files(stream, label, max_depth, max_bytes):
    with tempfile.TemporaryFile() as plain:
        unpacked(stream, plain, label)
        expected = regular_files(plain)
        read = 0
        for name, data in archives.tar_members(plain, label, max_bytes):
            read += name != archives.NAMES
            for path, inner in archives.walk(name, data, label, max_depth, max_bytes):
                yield label + path, path, inner
        if read != expected:
            raise archives.ScanError(
                "%sholds %d files, and the step read %d, so nothing is pushed. Ask the images lead to look at "
                "tools/image-secret-scan." % (label, expected, read)
            )


def checked_members(image, file, label):
    members = image.getmembers()
    if len({member.name for member in members}) != len(members):
        raise archives.unread(label, "two of its members have the same name")
    if any(member.type not in tarfile.SUPPORTED_TYPES for member in members):
        raise archives.unread(label, "it holds an entry of a type that the step does not know")
    archives.only_zeros(file, image.offset, label)
    return members


def files(path, max_depth=archives.MAX_DEPTH, max_bytes=archives.MAX_BYTES):
    try:
        with open(path, "rb") as file, tarfile.open(fileobj=file, mode="r:") as image:
            def blob(name):
                return archives.bounded(image.extractfile(name), name, max_bytes)

            members = checked_members(image, file, "the image file %s" % path)
            manifest = blob("manifest.json")
            listed = parsed(manifest, "the manifest of the image")
            if len(listed) != 1:
                raise archives.ScanError(
                    "The image file %s holds %d images, and the push sends one, so nothing is pushed. Build each image "
                    "into its own file." % (path, len(listed))
                )
            yield "manifest", "manifest", manifest
            for name, data in configuration(blob(listed[0]["Config"])):
                place = name if name == "configuration" else "configuration: " + name
                yield place, name, data
            for number, layer in enumerate(listed[0]["Layers"], start=1):
                yield from layer_files(image.extractfile(layer), "layer %d: " % number, max_depth, max_bytes)
            named = {"manifest.json", listed[0]["Config"], *listed[0]["Layers"]}
            for member in members:
                if member.isreg() and member.name not in named:
                    for name, inner in archives.walk(member.name, blob(member.name), "image file: ", max_depth, max_bytes):
                        yield "image file: " + name, name, inner
            names = [text for member in members for text in (member.name, member.linkname, *member.pax_headers.values())]
            yield "image file: names", archives.NAMES, "\n".join(names).encode(errors="surrogateescape")
    except (*archives.BROKEN, KeyError) as error:
        stop("the image file %s" % path, error)
